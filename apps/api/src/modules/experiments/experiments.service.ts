import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CallerCache } from '../api-keys/caller-cache.js';
import { Router } from '../gateway/routing/router.js';
import type { Policy } from '../gateway/routing/policy.js';
import type { ExperimentDto } from './experiments.controller.js';

@Injectable()
export class ExperimentsService {
  constructor(private readonly db: DataSource, private readonly router: Router, private readonly cache: CallerCache) {}

  async start(teamId: string, { candidate, sample_percent, hours, mode }: ExperimentDto, actorId: string) {
    if (mode === 'split' && sample_percent === 100) throw new BadRequestException('Keep at least 1% of traffic in the control group');
    const experiment = await this.db.transaction(async (tx) => {
      const [team] = await tx.query<{ routing_policy: Policy }[]>(
        'SELECT routing_policy FROM teams WHERE id=$1 FOR UPDATE', [teamId],
      );
      if (!team) throw new NotFoundException('Team unavailable');
      const { candidates } = this.router.resolve('auto', team.routing_policy, 'completion');
      if (!candidates.slice(1).some((t) => t.model === candidate)) {
        throw new BadRequestException('Select an available candidate different from the current primary model');
      }
      await tx.query(
        'UPDATE traffic_experiments SET ended_at=expires_at WHERE team_id=$1 AND ended_at IS NULL AND expires_at<=now()', [teamId],
      );
      const [created] = await tx.query<{ id: string }[]>(
        `INSERT INTO traffic_experiments(team_id,actor_id,mode,candidate,sample_percent,expires_at)
         VALUES ($1,$2,$3,$4,$5,now()+make_interval(hours=>$6)) ON CONFLICT DO NOTHING RETURNING id`,
        [teamId, actorId, mode, candidate, sample_percent, hours],
      );
      if (!created) throw new ConflictException('Stop the active experiment before starting a new one');
      return created;
    });
    await this.cache.invalidate(teamId);
    return experiment;
  }

  async stop(teamId: string, id: string) {
    const rows = await this.db.query(
      `WITH stopped AS (
        UPDATE traffic_experiments SET ended_at=least(now(),expires_at)
        WHERE id=$1 AND team_id=$2 AND ended_at IS NULL RETURNING id
      ) SELECT id FROM stopped`, [id, teamId],
    );
    if (!rows.length) throw new NotFoundException('No active experiment with that ID');
    await this.cache.invalidate(teamId);
  }

  /** Keep historical arms separate, even when the same candidate is used in multiple experiments. */
  report(teamId: string) {
    return this.db.query(
      `WITH recent AS (
         SELECT id,mode,candidate,sample_percent,started_at,expires_at,
           coalesce(ended_at,CASE WHEN expires_at<=now() THEN expires_at END) AS ended_at
         FROM traffic_experiments WHERE team_id=$1 AND started_at >= now()-interval '30 days'
         ORDER BY started_at DESC LIMIT 10
       )
       SELECT recent.*,
         (SELECT jsonb_agg(stats ORDER BY variant DESC) FROM (
           SELECT variant,count(*)::int AS requests,
             count(*) FILTER (WHERE outcome='ok')::int AS successes,
             count(*) FILTER (WHERE fallback)::int AS fallbacks,
             count(output_agrees)::int AS compared, count(*) FILTER (WHERE output_agrees)::int AS matches,
             round(avg(latency_ms) FILTER (WHERE outcome='ok'))::int AS mean_ms,
             round((percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) FILTER (WHERE outcome='ok'))::numeric)::int AS p95_ms,
             sum(cost_inr)::float8 AS cost_inr,
             coalesce(array_agg(DISTINCT model) FILTER (WHERE model IS NOT NULL),'{}') AS models
           FROM traces WHERE team_id=$1 AND experiment_id=recent.id GROUP BY variant
         ) stats) AS arms,
         (SELECT jsonb_agg(samples) FROM (
           SELECT request_id,parent_request_id,variant,model,outcome,output_agrees
           FROM traces WHERE team_id=$1 AND experiment_id=recent.id ORDER BY created_at DESC LIMIT 6
         ) samples) AS examples
       FROM recent ORDER BY started_at DESC`, [teamId],
    );
  }
}
