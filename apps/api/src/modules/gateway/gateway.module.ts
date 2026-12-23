import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ApiKeysModule } from '../api-keys/api-keys.module.js';
import { LimitsModule } from '../limits/limits.module.js';
import { TracesModule } from '../traces/traces.module.js';
import { GatewayController } from './gateway.controller.js';
import { GatewayService } from './gateway.service.js';
import { ProviderHealthController } from './provider-health.controller.js';
import { loadTargets } from './providers/catalogue.js';
import { Router } from './routing/router.js';
import { OpenAiErrorFilter } from './openai-error.filter.js';

@Module({
  imports: [ApiKeysModule, LimitsModule, TracesModule],
  controllers: [GatewayController, ProviderHealthController],
  providers: [
    GatewayService,
    { provide: Router, useFactory: () => new Router(loadTargets(process.env)) },
    { provide: APP_FILTER, useClass: OpenAiErrorFilter },
  ],
  exports: [Router],
})
export class GatewayModule {}
