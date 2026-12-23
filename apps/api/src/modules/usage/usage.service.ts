import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { istPeriod } from '../../common/ist.js';
import { UsageEntry } from './usage-entry.entity.js';

export interface Spend {
  spent_inr: number;
  spent_tokens: number;
}

@Injectable()
export class UsageService {
  constructor(@InjectRepository(UsageEntry) private readonly entries: Repository<UsageEntry>) {}

  /** Safe to repeat: a request that is already recorded is skipped. */
  async record(entries: UsageEntry[]): Promise<void> {
    if (entries.length > 0) await this.entries.createQueryBuilder().insert().values(entries).orIgnore().execute();
  }

  /** This month's spend of every team that has any. */
  async monthByTeam(teamId?: string): Promise<Map<string, Spend>> {
    const rows = await this.entries.query<(Spend & { team_id: string })[]>(
      `SELECT team_id, sum(cost_inr)::float8 AS spent_inr, sum(total_tokens)::float8 AS spent_tokens
       FROM usage_ledger WHERE created_at >= $1 AND ($2::uuid IS NULL OR team_id = $2) GROUP BY team_id`,
      [istPeriod().monthStart, teamId ?? null],
    );
    return new Map(rows.map(({ team_id, ...spend }) => [team_id, spend]));
  }

  async monthOf(teamId: string): Promise<Spend> {
    return (await this.monthByTeam(teamId)).get(teamId) ?? { spent_inr: 0, spent_tokens: 0 };
  }

  async todayInr(): Promise<number> {
    const [{ total }] = await this.entries.query<{ total: number }[]>(
      'SELECT coalesce(sum(cost_inr), 0)::float8 AS total FROM usage_ledger WHERE created_at >= $1',
      [istPeriod().dayStart],
    );
    return total;
  }
}
