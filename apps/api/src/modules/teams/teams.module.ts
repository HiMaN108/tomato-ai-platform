import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsageModule } from '../usage/usage.module.js';
import { Team } from './team.entity.js';
import { AdminTeamsController, MyTeamController } from './teams.controller.js';
import { TeamsService } from './teams.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Team]), UsageModule],
  controllers: [AdminTeamsController, MyTeamController],
  providers: [TeamsService],
  exports: [TeamsService],
})
export class TeamsModule {}
