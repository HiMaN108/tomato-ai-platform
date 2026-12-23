import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CurrentTeamId, Roles } from '../auth/auth.decorators.js';
import { CreateTeamDto } from './create-team.dto.js';
import { TeamsService } from './teams.service.js';
import { UpdateTeamDto } from './update-team.dto.js';

@Roles('admin')
@Controller('admin/teams')
export class AdminTeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  list() {
    return this.teams.list();
  }

  @Post()
  create(@Body() dto: CreateTeamDto) {
    return this.teams.create(dto);
  }

  @Patch(':id')
  @HttpCode(204)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTeamDto) {
    return this.teams.setPolicy(id, dto.routing_policy);
  }
}

@Roles('member')
@Controller('team')
export class MyTeamController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  get(@CurrentTeamId() teamId: string) {
    return this.teams.get(teamId);
  }
}
