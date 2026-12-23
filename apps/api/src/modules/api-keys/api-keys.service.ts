import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { randomToken, sha256 } from '../../common/crypto.js';
import type { Caller } from '../gateway/gateway.service.js';
import { ApiKey } from './api-key.entity.js';

@Injectable()
export class ApiKeysService {
  constructor(@InjectRepository(ApiKey) private readonly keys: Repository<ApiKey>) {}

  list(teamId: string): Promise<ApiKey[]> {
    return this.keys.find({ where: { team_id: teamId }, order: { created_at: 'DESC' } });
  }

  /** Runs on every gateway request, so it is one indexed query. Reading it fresh makes revoking immediate. */
  async findCaller(key: string): Promise<Caller | null> {
    const [caller] = await this.keys.query<Caller[]>(
      `SELECT k.id AS "keyId", t.id AS "teamId", t.routing_policy AS "policy", t.rpm,
              t.budget_inr::float8 AS "budgetInr", t.budget_tokens::float8 AS "budgetTokens"
       FROM api_keys k JOIN teams t ON t.id = k.team_id
       WHERE k.key_hash = $1 AND k.revoked_at IS NULL`,
      [sha256(key)],
    );
    return caller ?? null;
  }

  /** The full key is returned here and never again: only its hash is stored. */
  async create(teamId: string, name: string) {
    const key = `tmt_${randomToken()}`;
    const { id, prefix } = await this.keys.save({
      team_id: teamId,
      name,
      prefix: key.slice(0, 12),
      key_hash: sha256(key),
    });
    return { id, name, prefix, api_key: key };
  }

  async revoke(teamId: string, id: string): Promise<void> {
    // Another team's key gives the same 404 as a missing one, so IDs cannot be probed.
    const { affected } = await this.keys.update({ id, team_id: teamId, revoked_at: IsNull() }, { revoked_at: new Date() });
    if (!affected) throw new NotFoundException('No active key with that ID');
  }
}
