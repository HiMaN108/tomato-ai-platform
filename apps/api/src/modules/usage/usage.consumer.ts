import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { connectBlocking } from '../../common/redis.js';
import type { UsageEntry } from './usage-entry.entity.js';
import { UsageService } from './usage.service.js';

export const USAGE_STREAM = 'usage';
const GROUP = 'ledger';
const BATCH = 200;
/** Events another worker took this long ago without finishing are taken over: it probably crashed. */
const ABANDONED_MS = 60_000;

type StreamEntry = [id: string, fields: string[]];

/** Moves usage from the Redis stream to Postgres. An event leaves the stream only after it is saved. */
@Injectable()
export class UsageConsumer implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly redis = connectBlocking();
  private readonly name = randomUUID();
  private stopped = false;

  constructor(private readonly usage: UsageService) {}

  onApplicationBootstrap(): void {
    void this.loop();
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    this.redis.disconnect();
  }

  private async loop(): Promise<void> {
    while (!this.stopped) {
      try {
        // Repeated in the loop, because the group is gone if Redis loses its data.
        await this.redis.xgroup('CREATE', USAGE_STREAM, GROUP, '0', 'MKSTREAM').catch((error: Error) => {
          if (!error.message.startsWith('BUSYGROUP')) throw error;
        });
        const [, abandoned] = (await this.redis.xautoclaim(USAGE_STREAM, GROUP, this.name, ABANDONED_MS, '0', 'COUNT', BATCH)) as [string, StreamEntry[]];
        await this.save(abandoned);
        const fresh = (await this.redis.xreadgroup('GROUP', GROUP, this.name, 'COUNT', BATCH, 'BLOCK', 5000, 'STREAMS', USAGE_STREAM, '>')) as
          | [string, StreamEntry[]][]
          | null;
        await this.save(fresh?.[0][1] ?? []);
      } catch (error) {
        if (this.stopped) return;
        console.error(JSON.stringify({ event: 'usage_consumer_error', message: (error as Error).message }));
        await sleep(1000);
      }
    }
  }

  private async save(events: StreamEntry[]): Promise<void> {
    if (events.length === 0) return;
    await this.usage.record(events.map(([, fields]) => JSON.parse(fields[1]) as UsageEntry));
    const ids = events.map(([id]) => id);
    await this.redis.multi().xack(USAGE_STREAM, GROUP, ...ids).xdel(USAGE_STREAM, ...ids).exec();
  }
}
