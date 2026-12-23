import { Injectable } from '@nestjs/common';
import { StreamConsumer } from '../../common/stream-consumer.js';
import type { Trace } from './trace.entity.js';
import { TRACES_STREAM } from './trace.recorder.js';
import { TracesService } from './traces.service.js';

const CLEAN_EVERY_MS = 60 * 60_000;

@Injectable()
export class TraceConsumer extends StreamConsumer<Trace> {
  private cleaner?: NodeJS.Timeout;

  constructor(private readonly traces: TracesService) {
    super(TRACES_STREAM);
  }

  override onApplicationBootstrap(): void {
    super.onApplicationBootstrap();
    this.cleaner = setInterval(() => {
      this.traces.deleteOld().catch((error: Error) => console.error(JSON.stringify({ event: 'trace_cleanup_failed', message: error.message })));
    }, CLEAN_EVERY_MS);
  }

  override onApplicationShutdown(): void {
    clearInterval(this.cleaner);
    super.onApplicationShutdown();
  }

  protected save(traces: Trace[]): Promise<void> {
    return this.traces.save(traces);
  }
}
