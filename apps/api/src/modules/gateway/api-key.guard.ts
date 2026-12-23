import { Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ApiKeysService } from '../api-keys/api-keys.service.js';
import type { Caller } from './gateway.service.js';

export type GatewayRequest = FastifyRequest & { caller: Caller };

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly keys: ApiKeysService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<GatewayRequest>();
    const key = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    const caller = key ? await this.keys.findCaller(key) : null;
    if (!caller) throw new UnauthorizedException('Missing, wrong or revoked API key. Send "Authorization: Bearer <team key>"');
    request.caller = caller;
    return true;
  }
}
