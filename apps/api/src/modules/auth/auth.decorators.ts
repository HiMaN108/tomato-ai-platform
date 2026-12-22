import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { UserRole } from '../users/user.entity.js';

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
  team_id: string | null;
}

export type AuthedRequest = FastifyRequest & { user?: SessionUser };

/** Opens a route to everyone. Without it, every route needs a login. */
export const Public = () => SetMetadata('public', true);

export const Roles = (...roles: UserRole[]) => SetMetadata('roles', roles);

export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext) => context.switchToHttp().getRequest<AuthedRequest>().user,
);

/** The signed-in member's team. It comes from the session, never from the request, so it cannot be forged. */
export const CurrentTeamId = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const teamId = context.switchToHttp().getRequest<AuthedRequest>().user?.team_id;
  if (!teamId) throw new Error('CurrentTeamId used on a route that is not limited to members');
  return teamId;
});
