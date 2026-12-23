import { Injectable } from '@nestjs/common';
import { StreamConsumer } from '../../common/stream-consumer.js';
import type { UsageEntry } from './usage-entry.entity.js';
import { UsageService } from './usage.service.js';

export const USAGE_STREAM = 'usage';

@Injectable()
export class UsageConsumer extends StreamConsumer<UsageEntry> {
  constructor(private readonly usage: UsageService) {
    super(USAGE_STREAM);
  }

  protected save(entries: UsageEntry[]): Promise<void> {
    return this.usage.record(entries);
  }
}
