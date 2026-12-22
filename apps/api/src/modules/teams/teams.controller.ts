import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentTeamId, Roles } from '../auth/auth.decorators.js';
import { CreateTeamDto } from './create-team.dto.js';
import { TeamsService } from './teams.service.js';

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
