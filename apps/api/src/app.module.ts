import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { dataSourceOptions } from './database/data-source.js';
import { ApiKeysModule } from './modules/api-keys/api-keys.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { HealthController } from './modules/health/health.controller.js';
import { TeamsModule } from './modules/teams/teams.module.js';

@Module({
  imports: [TypeOrmModule.forRoot(dataSourceOptions), AuthModule, TeamsModule, ApiKeysModule],
  controllers: [HealthController],
})
export class AppModule {}
