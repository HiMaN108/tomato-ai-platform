import { services } from '../../config/env.js';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { connectFast } from '../../common/redis.js';
import { AUTH_PUBLISHER, AUTH_SUBSCRIBER, CallerCache } from './caller-cache.js';
import { ApiKey } from './api-key.entity.js';
import { AdminKeysController, ApiKeysController } from './api-keys.controller.js';
import { ApiKeysService } from './api-keys.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([ApiKey])],
  controllers: services.control ? [ApiKeysController, AdminKeysController] : [],
  providers: [
    ApiKeysService, CallerCache,
    { provide: AUTH_PUBLISHER, useFactory: connectFast },
    { provide: AUTH_SUBSCRIBER, useFactory: connectFast },
  ],
  exports: [ApiKeysService, CallerCache],
})
export class ApiKeysModule {}
