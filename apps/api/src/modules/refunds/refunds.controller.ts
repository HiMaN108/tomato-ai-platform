import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Roles, WorkspaceTeam } from '../auth/auth.decorators.js';
import { RefundsService } from './refunds.service.js';
import { ResolveDto } from './resolve.dto.js';

@Roles('admin', 'member')
@Controller('workspace/:teamId/refunds')
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @Get()
  list(@WorkspaceTeam() teamId: string) {
    return this.refunds.orders(teamId);
  }

  @Post()
  @HttpCode(200)
  resolve(@WorkspaceTeam() teamId: string, @Body() dto: ResolveDto) {
    return this.refunds.resolve(teamId, dto);
  }
}
