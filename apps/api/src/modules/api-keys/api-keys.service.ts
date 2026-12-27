import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, QueryFailedError, Repository } from 'typeorm';
import { randomToken, sha256 } from '../../common/crypto.js';
import { GatewayError } from '../gateway/openai-error.js';
import { CallerCache } from './caller-cache.js';
import type { Caller } from '../gateway/gateway.service.js';
import { ApiKey } from './api-key.entity.js';

const ACTIVE_EXPERIMENT = `LEFT JOIN traffic_experiments e ON e.team_id=t.id AND e.ended_at IS NULL AND e.expires_at>now()`;
const TEAM_SETTINGS = `t.id AS "teamId", t.routing_policy AS "policy", t.rpm, t.blocked_topics AS "blockedTopics",
  t.cache_threshold AS "cacheThreshold", t.cache_enabled AS "cacheEnabled", t.cache_ttl_seconds AS "cacheTtl",
  t.cache_epoch AS "cacheEpoch", t.budget_inr::float8 AS "budgetInr", t.budget_tokens::float8 AS "budgetTokens",
  CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('id',e.id,'mode',e.mode,'sample_percent',e.sample_percent,
    'candidate',e.candidate,'expires_at',e.expires_at) END AS experiment`;

@Injectable()
export class ApiKeysService {
  constructor(@InjectRepository(ApiKey) private readonly keys: Repository<ApiKey>, private readonly cache: CallerCache) {}

  list(teamId: string): Promise<ApiKey[]> {
    return this.keys.find({ where: { team_id: teamId }, order: { created_at: 'DESC' } });
  }

  async findCaller(key: string): Promise<Caller | null> {
    if (!/^tmt_[a-zA-Z0-9_-]{43}$/.test(key)) return null;
    const hash = sha256(key);
    return this.cache.find(hash, async () => {
      try {
        const [caller] = await this.keys.query<Caller[]>(
          `SELECT k.id AS "keyId", ${TEAM_SETTINGS}
           FROM api_keys k JOIN teams t ON t.id = k.team_id ${ACTIVE_EXPERIMENT}
           WHERE k.key_hash = $1 AND k.revoked_at IS NULL`, [hash],
        );
        return caller ?? null;
      } catch {
        throw new GatewayError(503, 'configuration_unavailable', 'Could not verify your key. Try again shortly.');
      }
    });
  }

  /** Session-authorized workloads share one rate-limit bucket per team, without storing a service key. */
  async workspaceCaller(teamId: string): Promise<Caller> {
    const [caller] = await this.keys.query<Caller[]>(`SELECT t.id AS "keyId", ${TEAM_SETTINGS} FROM teams t ${ACTIVE_EXPERIMENT} WHERE t.id=$1`, [teamId]);
    if (!caller) throw new NotFoundException('Team unavailable');
    return caller;
  }

  /** The full key is returned here and never again: only its hash is stored. */
  async create(teamId: string, name: string) {
    const key = `tmt_${randomToken()}`;
    const { id, prefix } = await this.keys.save({
      team_id: teamId,
      name,
      prefix: key.slice(0, 12),
      key_hash: sha256(key),
    }).catch((error: unknown) => {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23503') throw new NotFoundException('Team unavailable');
      throw error;
    });
    return { id, name, prefix, api_key: key };
  }

  async revoke(teamId: string, id: string): Promise<void> {
    // Another team's key gives the same 404 as a missing one, so IDs cannot be probed.
    const { affected } = await this.keys.update({ id, team_id: teamId, revoked_at: IsNull() }, { revoked_at: new Date() });
    if (!affected) throw new NotFoundException('No active key with that ID');
    await this.cache.invalidate(teamId);
  }
}
