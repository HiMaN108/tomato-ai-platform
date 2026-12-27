import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Equals, IsIn, IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser, Roles, WorkspaceTeam, type SessionUser } from '../auth/auth.decorators.js';
import { ExperimentsService } from './experiments.service.js';

export class ExperimentDto {
  @IsIn(['split', 'shadow'])
  mode: 'split' | 'shadow';

  @IsString()
  @MaxLength(120)
  candidate: string;

  @IsInt()
  @Min(1)
  @Max(100)
  sample_percent: number;

  @IsInt()
  @Min(1)
  @Max(24)
  hours: number;

  @Equals(true, { message: 'Acknowledge provider charges to start the experiment' })
  acknowledge_charges: true;
}

@Roles('admin')
@Controller('workspace/:teamId/experiments')
export class ExperimentsController {
  constructor(private readonly experiments: ExperimentsService) {}

  @Get()
  report(@WorkspaceTeam() teamId: string) {
    return this.experiments.report(teamId);
  }

  @Post()
  start(@WorkspaceTeam() teamId: string, @Body() dto: ExperimentDto, @CurrentUser() actor: SessionUser) {
    return this.experiments.start(teamId, dto, actor.id);
  }

  @Post(':id/stop')
  @HttpCode(204)
  stop(@WorkspaceTeam() teamId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.experiments.stop(teamId, id);
  }
}
