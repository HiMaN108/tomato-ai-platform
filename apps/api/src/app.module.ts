import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { dataSourceOptions } from './database/data-source.js';
import { env, services } from './config/env.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { ApiKeysModule } from './modules/api-keys/api-keys.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { RefundsModule } from './modules/refunds/refunds.module.js';
import { EvaluationsModule } from './modules/evaluations/evaluations.module.js';
import { EvalHooksModule } from './modules/eval-hooks/eval-hooks.module.js';
import { GatewayModule } from './modules/gateway/gateway.module.js';
import { HealthController } from './modules/health/health.controller.js';
import { TeamsModule } from './modules/teams/teams.module.js';

@Module({
  imports: [
    TypeOrmModule.forRoot(dataSourceOptions),
    AuthModule,
    ApiKeysModule,
    GatewayModule,
    ...(services.control ? [TeamsModule] : []),
    ...(services.control || services.worker ? [EvaluationsModule] : []),
    ...(services.agent ? [RefundsModule] : []),
    ...(services.control && env.mcpEnabled ? [AnalyticsModule] : []),
    ...(services.control && env.evalHooks ? [EvalHooksModule] : []),
  ],
  controllers: [HealthController],
})
export class AppModule {}
