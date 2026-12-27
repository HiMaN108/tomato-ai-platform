import { isUUID } from 'class-validator';
import { NotFoundException, createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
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

/** Admin workspaces have an explicit team in the path. A member can only address their own workspace. */
export const WorkspaceTeam = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const { params, user } = context.switchToHttp().getRequest<AuthedRequest>();
  const { teamId } = params as { teamId?: string };
  if (!user || !teamId || !isUUID(teamId) || (user.role !== 'admin' && teamId !== user.team_id)) {
    throw new NotFoundException('Workspace unavailable');
  }
  return teamId;
});

export const CurrentTeamId = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const teamId = context.switchToHttp().getRequest<AuthedRequest>().user?.team_id;
  if (!teamId) throw new Error('CurrentTeamId used on a route that is not limited to members');
  return teamId;
});
