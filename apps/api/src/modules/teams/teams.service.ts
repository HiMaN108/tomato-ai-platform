import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import { hashPassword } from '../../common/crypto.js';
import { UsageService, type Spend } from '../usage/usage.service.js';
import { User } from '../users/user.entity.js';
import type { CreateTeamDto } from './create-team.dto.js';
import { Team } from './team.entity.js';
import type { UpdateTeamDto } from './update-team.dto.js';

const UNIQUE_VIOLATION = '23505';

@Injectable()
export class TeamsService {
  constructor(
    private readonly db: DataSource,
    @InjectRepository(Team) private readonly teams: Repository<Team>,
    private readonly usage: UsageService,
  ) {}

  async list(): Promise<(Team & Spend)[]> {
    const [teams, spend] = await Promise.all([this.teams.find({ order: { created_at: 'DESC' } }), this.usage.monthByTeam()]);
    return teams.map((team) => Object.assign(team, spend.get(team.id) ?? { spent_inr: 0, spent_tokens: 0 }));
  }

  async get(id: string): Promise<Team & Spend> {
    const [team, spend] = await Promise.all([this.teams.findOneByOrFail({ id }), this.usage.monthOf(id)]);
    return Object.assign(team, spend);
  }

  async update(id: string, { routing_policy, rpm, budget_inr, budget_tokens }: UpdateTeamDto): Promise<void> {
    const changes = Object.fromEntries(
      Object.entries({ routing_policy, rpm, budget_inr, budget_tokens }).filter(([, value]) => value !== undefined),
    );
    if (Object.keys(changes).length === 0) throw new BadRequestException('Nothing to change');
    const { affected } = await this.teams.update({ id }, changes);
    if (!affected) throw new NotFoundException('No team with that ID');
  }

  /** For the eval hook. These teams have an API key but no login. */
  createTestTeam(team: Pick<Team, 'name' | 'rpm' | 'budget_inr' | 'blocked_topics'>): Promise<Team> {
    return this.teams.save({ ...team, budget_tokens: null, is_test: true });
  }

  async create({ email, password, ...limits }: CreateTeamDto): Promise<Team> {
    const password_hash = await hashPassword(password);
    try {
      // Together, so a team is never left without a login.
      return await this.db.transaction(async (tx) => {
        const team = await tx.save(Team, {
          name: limits.name,
          rpm: limits.rpm,
          budget_inr: limits.budget_inr ?? null,
          budget_tokens: limits.budget_tokens ?? null,
          routing_policy: limits.routing_policy ?? 'cheapest',
        });
        await tx.insert(User, { email, password_hash, role: 'member', team_id: team.id });
        return team;
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === UNIQUE_VIOLATION) {
        throw new ConflictException('That email already has a login');
      }
      throw error;
    }
  }
}
