import { Inject, Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Caller } from '../gateway/gateway.service.js';

export const AUTH_PUBLISHER = Symbol('AUTH_PUBLISHER');
export const AUTH_SUBSCRIBER = Symbol('AUTH_SUBSCRIBER');
const TTL_MS = 2_000;
const MAX_ENTRIES = 2_000;

/** Cache only successful lookups and only their token digests. A live invalidation subscription
 * is required for reuse. A brief TTL also bounds staleness if a publisher loses connectivity. */
@Injectable()
export class CallerCache implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly entries = new Map<string, { caller: Caller; until: number }>();
  private epoch = 0;
  private subscribed = false;
  private readonly channel: string;

  constructor(
    @Inject(AUTH_PUBLISHER) private readonly publisher: Redis,
    @Inject(AUTH_SUBSCRIBER) private readonly subscriber: Redis,
  ) {
    // Redis pub/sub spans logical databases. Keep test and production invalidations separate.
    this.channel = `tomato:caller-changed:${publisher.options.db ?? 0}`;
  }

  onApplicationBootstrap(): void {
    const subscribe = () => {
      void this.subscriber.subscribe(this.channel).then(() => {
        this.subscribed = this.subscriber.status === 'ready';
      }).catch(() => this.clear());
    };
    this.subscriber.on('message', (channel: string, teamId: string) => {
      if (channel === this.channel) this.evict(teamId);
    });
    this.subscriber.on('close', () => this.clear());
    this.subscriber.on('ready', subscribe);
    if (this.subscriber.status === 'ready') subscribe();
  }

  onApplicationShutdown(): void {
    this.clear();
    this.subscriber.disconnect();
    this.publisher.disconnect();
  }

  async find(hash: string, load: () => Promise<Caller | null>): Promise<Caller | null> {
    const now = performance.now();
    const cached = this.entries.get(hash);
    if (cached && cached.until > now && this.ready()) return cached.caller;
    this.entries.delete(hash);

    // A settings update racing the database read must not repopulate the invalidated entry.
    const epoch = this.epoch;
    const caller = await load();
    if (caller && epoch === this.epoch && this.ready()) {
      if (this.entries.size >= MAX_ENTRIES) this.entries.delete(this.entries.keys().next().value!);
      this.entries.set(hash, { caller, until: now + TTL_MS });
    }
    return caller;
  }

  async invalidate(teamId: string): Promise<void> {
    this.evict(teamId);
    try {
      await this.publisher.publish(this.channel, teamId);
    } catch {
      console.warn(JSON.stringify({ event: 'caller_invalidation_unavailable' }));
    }
  }

  private ready(): boolean {
    return this.subscribed && this.subscriber.status === 'ready' && this.publisher.status === 'ready';
  }

  private evict(teamId: string): void {
    this.epoch++;
    for (const [hash, entry] of this.entries) {
      if (entry.caller.teamId === teamId) this.entries.delete(hash);
    }
  }

  private clear(): void {
    this.epoch++;
    this.subscribed = false;
    this.entries.clear();
  }
}
