import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module.js';
import { GatewayModule } from '../gateway/gateway.module.js';
import { TeamsModule } from '../teams/teams.module.js';
import { EvalHooksController } from './eval-hooks.controller.js';

@Module({
  imports: [ApiKeysModule, GatewayModule, TeamsModule],
  controllers: [EvalHooksController],
})
export class EvalHooksModule {}
