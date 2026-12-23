import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { connectBlocking } from './redis.js';

const GROUP = 'postgres';
const BATCH = 200;
/** Events another worker took this long ago without finishing are taken over: it probably crashed. */
const ABANDONED_MS = 60_000;

type StreamEntry = [id: string, fields: string[]];

/** Moves events from a Redis stream to Postgres. An event leaves the stream only after it is saved. */
export abstract class StreamConsumer<T> implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly redis = connectBlocking();
  private readonly name = randomUUID();
  private stopped = false;

  protected constructor(private readonly stream: string) {}

  /** May receive the same event twice, so saving must be safe to repeat. */
  protected abstract save(events: T[]): Promise<void>;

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
        await this.redis.xgroup('CREATE', this.stream, GROUP, '0', 'MKSTREAM').catch((error: Error) => {
          if (!error.message.startsWith('BUSYGROUP')) throw error;
        });
        const [, abandoned] = (await this.redis.xautoclaim(this.stream, GROUP, this.name, ABANDONED_MS, '0', 'COUNT', BATCH)) as [string, StreamEntry[]];
        await this.move(abandoned);
        const fresh = (await this.redis.xreadgroup('GROUP', GROUP, this.name, 'COUNT', BATCH, 'BLOCK', 5000, 'STREAMS', this.stream, '>')) as
          | [string, StreamEntry[]][]
          | null;
        await this.move(fresh?.[0][1] ?? []);
      } catch (error) {
        if (this.stopped) return;
        console.error(JSON.stringify({ event: 'consumer_error', stream: this.stream, message: (error as Error).message }));
        await sleep(1000);
      }
    }
  }

  private async move(entries: StreamEntry[]): Promise<void> {
    if (entries.length === 0) return;
    await this.save(entries.map(([, fields]) => JSON.parse(fields[1]) as T));
    const ids = entries.map(([id]) => id);
    await this.redis.multi().xack(this.stream, GROUP, ...ids).xdel(this.stream, ...ids).exec();
  }
}
