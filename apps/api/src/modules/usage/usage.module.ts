import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsageEntry } from './usage-entry.entity.js';
import { UsageConsumer } from './usage.consumer.js';
import { UsageService } from './usage.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([UsageEntry])],
  providers: [UsageService, UsageConsumer],
  exports: [UsageService],
})
export class UsageModule {}
