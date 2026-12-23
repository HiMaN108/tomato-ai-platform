import { Controller, Get, Param, ParseUUIDPipe, Query, Req, UseGuards } from '@nestjs/common';
import { CurrentTeamId, Public, Roles } from '../auth/auth.decorators.js';
import { ApiKeyGuard, type GatewayRequest } from '../gateway/api-key.guard.js';
import { ActivityQueryDto } from './activity-query.dto.js';
import { TracesService } from './traces.service.js';

/** For programs: the key that made a request can read its trace. */
@Public()
@UseGuards(ApiKeyGuard)
@Controller('traces')
export class KeyTracesController {
  constructor(private readonly traces: TracesService) {}

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() { caller }: GatewayRequest) {
    return this.traces.get(id, caller.teamId);
  }
}

@Roles('admin')
@Controller('admin')
export class AdminTracesController {
  constructor(private readonly traces: TracesService) {}

  @Get('activity')
  activity(@Query() query: ActivityQueryDto) {
    return this.traces.activity(null, query);
  }

  @Get('traces')
  list(@Query() query: ActivityQueryDto) {
    return this.traces.list(null, query);
  }

  @Get('traces/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.traces.get(id, null);
  }
}

@Roles('member')
@Controller('team')
export class TeamTracesController {
  constructor(private readonly traces: TracesService) {}

  @Get('activity')
  activity(@CurrentTeamId() teamId: string, @Query() query: ActivityQueryDto) {
    return this.traces.activity(teamId, query);
  }

  @Get('traces')
  list(@CurrentTeamId() teamId: string, @Query() query: ActivityQueryDto) {
    return this.traces.list(teamId, query);
  }

  @Get('traces/:id')
  get(@CurrentTeamId() teamId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.traces.get(id, teamId);
  }
}
