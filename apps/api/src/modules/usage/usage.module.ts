import { services } from '../../config/env.js';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsageEntry } from './usage-entry.entity.js';
import { UsageConsumer } from './usage.consumer.js';
import { UsageService } from './usage.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([UsageEntry])],
  providers: [UsageService, ...(services.worker ? [UsageConsumer] : [])],
  exports: [UsageService],
})
export class UsageModule {}
