import { Module } from '@nestjs/common';
import { connectFast } from '../../common/redis.js';
import { env } from '../../config/env.js';
import { UsageModule } from '../usage/usage.module.js';
import { LIMITS_CONFIG, LIMITS_REDIS, LimitsService } from './limits.service.js';

@Module({
  imports: [UsageModule],
  providers: [
    LimitsService,
    { provide: LIMITS_REDIS, useFactory: connectFast },
    { provide: LIMITS_CONFIG, useValue: { usdInr: env.usdInr, dailyCapInr: env.dailyCapInr } },
  ],
  exports: [LimitsService],
})
export class LimitsModule {}
