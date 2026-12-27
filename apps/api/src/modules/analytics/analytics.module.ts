import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module.js';
import { TracesModule } from '../traces/traces.module.js';
import { UsageModule } from '../usage/usage.module.js';
import { McpController } from './mcp.controller.js';

@Module({
  imports: [ApiKeysModule, UsageModule, TracesModule],
  controllers: [McpController],
})
export class AnalyticsModule {}
