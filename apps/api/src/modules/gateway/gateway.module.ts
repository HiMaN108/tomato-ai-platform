import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ApiKeysModule } from '../api-keys/api-keys.module.js';
import { GatewayController } from './gateway.controller.js';
import { GatewayService } from './gateway.service.js';
import { OpenAiErrorFilter } from './openai-error.filter.js';

@Module({
  imports: [ApiKeysModule],
  controllers: [GatewayController],
  providers: [GatewayService, { provide: APP_FILTER, useClass: OpenAiErrorFilter }],
  exports: [GatewayService],
})
export class GatewayModule {}
