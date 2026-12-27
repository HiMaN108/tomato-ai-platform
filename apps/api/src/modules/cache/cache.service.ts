import { Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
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
    const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 120); });
    const pending = this.search(caller, key).catch(() => null).finally(() => { this.active--; });
    try {
      return await Promise.race([pending, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async search(caller: Scope, key: CacheKey): Promise<Lookup> {
    const { teamId, cacheThreshold, cacheTtl } = caller;
    const { scope, exact, critical, question } = key;
    const [same] = await this.db.query<Cached[]>(
      `SELECT answer FROM cache_entries WHERE team_id=$1 AND scope_hash=$2 AND question_hash=$3 AND expires_at > now()`,
      [teamId, scope, exact],
    );
    if (same) return { hit: same.answer };
    const embedding = await this.embeddings.encode(question);
    if (!embedding) return null;
    const vector = JSON.stringify(embedding);
    const [similar] = await this.db.query<Cached[]>(
      `SELECT answer FROM cache_entries
       WHERE team_id=$1 AND scope_hash=$2 AND critical_hash=$3 AND expires_at > now()
         AND 1 - (embedding <=> $4::vector) >= $5
       ORDER BY embedding <=> $4::vector LIMIT 1`,
      [teamId, scope, critical, vector, cacheThreshold],
    );
    if (similar) return { hit: similar.answer };
    return { save: (content) => {
      if (this.writes.size >= 100 || !content || content.length > 16_384 || containsPii(content)) return;
      const pending = this.db.query(
        `INSERT INTO cache_entries (team_id, scope_hash, question_hash, critical_hash, embedding, answer, expires_at)
         VALUES ($1,$2,$3,$4,$5::vector,$6,now() + $7 * interval '1 second')
         ON CONFLICT (team_id,scope_hash,question_hash) DO UPDATE
         SET answer=EXCLUDED.answer, embedding=EXCLUDED.embedding, expires_at=EXCLUDED.expires_at
         WHERE cache_entries.expires_at <= now()`,
        [teamId, scope, exact, critical, vector, content, cacheTtl],
      ).then(() => {}).catch(() => console.warn(JSON.stringify({ event: 'cache_write_failed' })));
      this.writes.add(pending);
      void pending.finally(() => this.writes.delete(pending));
    } };
  }
}
