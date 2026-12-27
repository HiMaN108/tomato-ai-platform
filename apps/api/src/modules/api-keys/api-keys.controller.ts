import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentTeamId, Roles } from '../auth/auth.decorators.js';
import { ApiKeysService } from './api-keys.service.js';
import { CreateKeyDto } from './create-key.dto.js';

@Roles('member')
@Controller('team/keys')
export class ApiKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  @Get()
  list(@CurrentTeamId() teamId: string) {
    return this.keys.list(teamId);
  }

  @Post()
  create(@CurrentTeamId() teamId: string, @Body() dto: CreateKeyDto) {
    return this.keys.create(teamId, dto.name);
  }

  @Delete(':id')
  @HttpCode(204)
  revoke(@CurrentTeamId() teamId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.keys.revoke(teamId, id);
  }
}

@Roles('admin')
@Controller('admin/teams/:teamId/keys')
export class AdminKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  @Get()
  list(@Param('teamId', ParseUUIDPipe) teamId: string) {
    return this.keys.list(teamId);
  }

  @Post()
  create(@Param('teamId', ParseUUIDPipe) teamId: string, @Body() dto: CreateKeyDto) {
    return this.keys.create(teamId, dto.name);
  }

  @Delete(':id')
  @HttpCode(204)
  revoke(@Param('teamId', ParseUUIDPipe) teamId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.keys.revoke(teamId, id);
  }
}
