import { Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ApiKeysService } from '../api-keys/api-keys.service.js';

export type GatewayRequest = FastifyRequest & { caller?: { teamId: string; keyId: string } };

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly keys: ApiKeysService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<GatewayRequest>();
    const key = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    const found = key ? await this.keys.findActive(key) : null;
    if (!found) throw new UnauthorizedException('Missing, wrong or revoked API key. Send "Authorization: Bearer <team key>"');
    request.caller = { teamId: found.team_id, keyId: found.id };
    return true;
  }
}
