import { services } from '../../config/env.js';
import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module.js';
import { GatewayModule } from '../gateway/gateway.module.js';
import { PromptsModule } from '../prompts/prompts.module.js';
import { EvalWorker } from './eval.worker.js';
import { EvaluationsService } from './evaluations.service.js';
import { LabController } from './lab.controller.js';

@Module({
  imports: [ApiKeysModule, GatewayModule, PromptsModule],
  controllers: services.control ? [LabController] : [],
  providers: [EvaluationsService, ...(services.worker ? [EvalWorker] : [])],
})
export class EvaluationsModule {}
