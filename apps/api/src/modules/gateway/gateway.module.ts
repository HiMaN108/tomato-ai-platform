import { ExperimentsController } from '../experiments/experiments.controller.js';
import { ExperimentsService } from '../experiments/experiments.service.js';
import { ShadowService } from '../experiments/shadow.service.js';
import { PromptsModule } from '../prompts/prompts.module.js';
import { CacheService } from '../cache/cache.service.js';
import { EmbeddingService } from '../cache/embedding.service.js';
import { services } from '../../config/env.js';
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
  imports: [PromptsModule, ApiKeysModule, LimitsModule, TracesModule],
  controllers: [
    ...(services.gateway ? [GatewayController] : []),
    ...(services.control ? [ProviderHealthController, ExperimentsController] : []),
  ],
  providers: [
    GatewayService, CacheService, EmbeddingService, ExperimentsService, ShadowService,
    { provide: Router, useFactory: () => new Router(loadTargets(process.env)) },
    { provide: APP_FILTER, useClass: OpenAiErrorFilter },
  ],
  exports: [Router, GatewayService, EmbeddingService],
})
export class GatewayModule {}
