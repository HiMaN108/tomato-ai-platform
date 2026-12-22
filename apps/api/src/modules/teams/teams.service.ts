import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import { hashPassword } from '../../common/crypto.js';
import { User } from '../users/user.entity.js';
import type { CreateTeamDto } from './create-team.dto.js';
import { Team } from './team.entity.js';

const UNIQUE_VIOLATION = '23505';

@Injectable()
export class TeamsService {
  constructor(
    private readonly db: DataSource,
    @InjectRepository(Team) private readonly teams: Repository<Team>,
  ) {}

  list(): Promise<Team[]> {
    return this.teams.find({ order: { created_at: 'DESC' } });
  }

  get(id: string): Promise<Team> {
    return this.teams.findOneByOrFail({ id });
  }

  /** For test teams, which use only an API key. */
  createWithoutLogin(team: Pick<Team, 'name' | 'rpm' | 'budget_inr' | 'blocked_topics'>): Promise<Team> {
    return this.teams.save({ ...team, budget_tokens: null });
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
