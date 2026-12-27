import { Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { env } from '../../config/env.js';
import { containsPii } from '../guardrails/redact.js';
import type { CacheKey, CachePolicy } from './cache-key.js';
import { EmbeddingService } from './embedding.service.js';

interface Scope extends CachePolicy { teamId: string }
export type Lookup = { hit: string } | { save: (content: string) => void } | null;
interface Cached { answer: string }

@Injectable()
export class CacheService implements OnApplicationBootstrap, OnApplicationShutdown {
  private cleanup?: NodeJS.Timeout;
  private readonly writes = new Set<Promise<void>>();
  private active = 0;

  constructor(private readonly db: DataSource, private readonly embeddings: EmbeddingService) {}

  onApplicationBootstrap(): void {
    if (process.env.SERVICE_ROLE && !['all', 'worker'].includes(process.env.SERVICE_ROLE)) return;
    this.cleanup = setInterval(() => {
      void this.db.query('DELETE FROM cache_entries WHERE ctid IN (SELECT ctid FROM cache_entries WHERE expires_at <= now() LIMIT 5000)')
        .catch(() => console.warn(JSON.stringify({ event: 'cache_cleanup_failed' })));
    }, 60_000);
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.cleanup);
    await Promise.allSettled(this.writes);
  }

  /** Caching is optional. Bound concurrent work as well as time waited by the caller. */
  async lookup(caller: Scope, key: CacheKey): Promise<Lookup> {
    if (!caller.cacheEnabled || !this.embeddings.ready() || this.active >= 32) return null;
    this.active++;
    let timer: NodeJS.Timeout | undefined;
    const pending = this.search(caller, key).catch(() => null).finally(() => { this.active--; });
    // Too slow is a miss. The search still finishes in the background, so the new answer can be saved.
    const late: Lookup = { save: (content) => void pending.then((found) => { if (found && 'save' in found) found.save(content); }) };
    const timeout = new Promise<Lookup>((resolve) => { timer = setTimeout(() => resolve(late), env.cacheBudgetMs); });
    try {
      return await Promise.race([pending, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async search(caller: Scope, key: CacheKey): Promise<Lookup> {
    const { teamId, cacheThreshold } = caller;
    const { scope, exact, critical, question } = key;
    // The same question has the same critical words, so one indexed read finds both kinds of candidate.
    const [candidate] = await this.db.query<(Cached & { same: boolean })[]>(
      `SELECT answer, question_hash=$4 AS same FROM cache_entries
       WHERE team_id=$1 AND scope_hash=$2 AND critical_hash=$3 AND expires_at > now()
       ORDER BY same DESC LIMIT 1`,
      [teamId, scope, critical, exact],
    );
    if (candidate?.same) return { hit: candidate.answer };
    // Most questions are new. They skip the model here, and are embedded only after the customer has the answer.
    if (!candidate) return { save: (content) => this.save(caller, key, content) };

    const embedding = await this.embeddings.encode(question);
    if (!embedding) return null;
    const [similar] = await this.db.query<Cached[]>(
      `SELECT answer FROM cache_entries
       WHERE team_id=$1 AND scope_hash=$2 AND critical_hash=$3 AND expires_at > now()
         AND 1 - (embedding <=> $4::vector) >= $5
       ORDER BY embedding <=> $4::vector LIMIT 1`,
      [teamId, scope, critical, JSON.stringify(embedding), cacheThreshold],
    );
    return similar ? { hit: similar.answer } : { save: (content) => this.save(caller, key, content, embedding) };
  }

  private save({ teamId, cacheTtl }: Scope, { scope, exact, critical, question }: CacheKey, content: string, known?: number[]): void {
    if (this.writes.size >= 100 || !content || content.length > 16_384 || containsPii(content)) return;
    const pending = (async () => {
      const embedding = known ?? await this.embeddings.encode(question);
      if (!embedding) return;
      await this.db.query(
        `INSERT INTO cache_entries (team_id, scope_hash, question_hash, critical_hash, embedding, answer, expires_at)
         VALUES ($1,$2,$3,$4,$5::vector,$6,now() + $7 * interval '1 second')
         ON CONFLICT (team_id,scope_hash,question_hash) DO UPDATE
         SET answer=EXCLUDED.answer, embedding=EXCLUDED.embedding, expires_at=EXCLUDED.expires_at
         WHERE cache_entries.expires_at <= now()`,
        [teamId, scope, exact, critical, JSON.stringify(embedding), content, cacheTtl],
      );
    })().catch(() => console.warn(JSON.stringify({ event: 'cache_write_failed' })));
    this.writes.add(pending);
    void pending.finally(() => this.writes.delete(pending));
  }
}
