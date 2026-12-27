import { Inject, Injectable, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Trace } from './trace.entity.js';
import { TracesService } from './traces.service.js';

export const TRACES_REDIS = Symbol('TRACES_REDIS');
export const TRACES_STREAM = 'traces';

export const recorderLimits = { buffer: 5000, batch: 500, flushMs: 200, stream: 100_000 };

/**
 * Keeps traces in memory for a moment and sends them on in batches, so no request waits for them.
 * A trace may be lost under extreme load. Money may not, which is why the usage ledger is separate.
 */
@Injectable()
export class TraceRecorder implements OnApplicationBootstrap, OnApplicationShutdown {
  private buffer: Trace[] = [];
  private dropped = 0;
  private flushing?: Promise<void>;
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(TRACES_REDIS) private readonly redis: Redis,
    private readonly traces: TracesService,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.flush(), recorderLimits.flushMs);
  }

  async onApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
    this.redis.disconnect();
  }

  record(trace: Trace): void {
    if (this.buffer.length < recorderLimits.buffer) this.buffer.push(trace);
    else this.dropped++;
  }

  flush(): Promise<void> {
    this.flushing ??= this.drain().finally(() => { this.flushing = undefined; });
    return this.flushing;
  }

  private async drain(): Promise<void> {
    try {
      while (this.buffer.length > 0) {
        const batch = this.buffer.slice(0, recorderLimits.batch);
        await this.send(batch);
        this.buffer.splice(0, batch.length); // only after it was sent
      }
      if (this.dropped > 0) {
        console.error(JSON.stringify({ event: 'traces_dropped', count: this.dropped }));
        this.dropped = 0;
      }
    } catch {
      // Redis and Postgres are both down. The batch stays in the buffer for the next try.
      console.error(JSON.stringify({ event: 'traces_waiting', count: this.buffer.length }));
    }
  }

  private async send(batch: Trace[]): Promise<void> {
    try {
      const pipeline = this.redis.pipeline();
      for (const trace of batch) pipeline.xadd(TRACES_STREAM, 'MAXLEN', '~', recorderLimits.stream, '*', 'event', JSON.stringify(trace));
      const failed = (await pipeline.exec())?.find(([error]) => error);
      if (failed) throw failed[0]!;
    } catch {
      await this.traces.save(batch); // a trace that is already saved is skipped
    }
  }
}
