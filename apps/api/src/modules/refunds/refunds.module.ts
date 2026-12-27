import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module.js';
import { GatewayModule } from '../gateway/gateway.module.js';
import { RefundsController } from './refunds.controller.js';
import { RefundsService } from './refunds.service.js';

@Module({
  imports: [ApiKeysModule, GatewayModule],
  controllers: [RefundsController], providers: [RefundsService],
})
export class RefundsModule {}
