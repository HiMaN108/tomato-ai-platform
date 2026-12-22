import { ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '../users/user.entity.js';
import type { AuthedRequest } from './auth.decorators.js';
import { AuthService } from './auth.service.js';

export const SESSION_COOKIE = 'tomato_session';

/** Applied to every route, so forgetting to protect one leaves it closed rather than open. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>('public', targets)) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const token = request.cookies[SESSION_COOKIE];
    const user = token ? await this.auth.userForToken(token) : null;
    if (!user) throw new UnauthorizedException('Please sign in');

    const roles = this.reflector.getAllAndOverride<UserRole[]>('roles', targets);
    if (roles && !roles.includes(user.role)) throw new ForbiddenException('You do not have access to this');

    request.user = user;
    return true;
  }
}
