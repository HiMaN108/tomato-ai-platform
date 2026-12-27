import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RANGES, type ActivityQueryDto } from './activity-query.dto.js';
import { Trace } from './trace.entity.js';

const KEEP = '30 days';
const LIST_LIMIT = 50;

/** $1 team or null, $2 include test teams. */
const VISIBLE = `($1::uuid IS NULL OR team_id = $1)
  AND ($1::uuid IS NOT NULL OR $2::boolean OR team_id NOT IN (SELECT id FROM teams WHERE is_test))`;

/** A median or p95 of nothing is null. Shown as "no data", never as zero. */
const percentile = (share: number, column: string) =>
  `(percentile_cont(${share}) WITHIN GROUP (ORDER BY ${column}) FILTER (WHERE outcome = 'ok'))::float8`;

export interface Activity {
  totals: {
    requests: number;
    answered: number;
    failed: number;
    limited: number;
    fallbacks: number;
    cache_hits: number;
    cache_lookups: number;
    cache_hit_rate: number | null;
    p50_ms: number | null;
    p95_ms: number | null;
    overhead_p95_ms: number | null;
    cost_inr: number;
  };
  timeline: { at: string; requests: number; failed: number; p50_ms: number | null; p95_ms: number | null }[];
  spend: { team_id: string; team: string; cost_inr: number; requests: number }[];
}

@Injectable()
export class TracesService {
  constructor(@InjectRepository(Trace) private readonly traces: Repository<Trace>) {}

  /** Safe to repeat: a trace that is already saved is skipped. */
  async save(traces: Trace[]): Promise<void> {
    if (traces.length > 0) await this.traces.createQueryBuilder().insert().values(traces).orIgnore().execute();
  }

  async deleteOld(): Promise<void> {
    await this.traces.query(`DELETE FROM traces WHERE created_at < now() - interval '${KEEP}'`);
  }

  /** teamId limits the search to one team. Null is for admins only. */
  async get(requestId: string, teamId: string | null): Promise<Trace & { team: string | null }> {
    const [trace] = await this.traces.query<(Trace & { team: string | null })[]>(
      `SELECT traces.*, traces.cost_inr::float8 AS cost_inr, teams.name AS team
       FROM traces LEFT JOIN teams ON teams.id = team_id
       WHERE request_id = $1 AND ($2::uuid IS NULL OR team_id = $2)`,
      [requestId, teamId],
    );
    // The same answer for "does not exist" and "belongs to another team".
    if (!trace) throw new NotFoundException('No trace with that ID. New traces take about a second to appear.');
    return trace;
  }

  list(teamId: string | null, { range, show, tests }: ActivityQueryDto) {
    return this.traces.query<Partial<Trace>[]>(
      `SELECT request_id, traces.created_at, teams.name AS team, source, prompt_version, outcome, status, error_code, route, provider, model,
              stream, fallback, cache_hit, cache_status, total_tokens, cost_inr::float8 AS cost_inr, latency_ms
       FROM traces LEFT JOIN teams ON teams.id = team_id
       WHERE ${VISIBLE} AND traces.created_at >= now() - $3::interval AND ($4 = 'all' OR outcome <> 'ok' OR fallback)
       ORDER BY traces.created_at DESC LIMIT ${LIST_LIMIT}`,
      [teamId, tests === 'show', RANGES[range].length, show],
    );
  }

  async activity(teamId: string | null, { range, tests }: ActivityQueryDto): Promise<Activity> {
    const { length, step } = RANGES[range];
    const scope = [teamId, tests === 'show', length];
    const [[totals], timeline, spend] = await Promise.all([
      this.traces.query<Omit<Activity['totals'], 'cost_inr'>[]>(
        `SELECT count(*)::int AS requests,
                count(*) FILTER (WHERE outcome = 'ok')::int AS answered,
                count(*) FILTER (WHERE outcome = 'failed')::int AS failed,
                count(*) FILTER (WHERE outcome = 'limited')::int AS limited,
                count(*) FILTER (WHERE outcome = 'ok' AND fallback)::int AS fallbacks,
                count(*) FILTER (WHERE cache_hit)::int AS cache_hits,
                count(*) FILTER (WHERE cache_status <> 'bypass')::int AS cache_lookups,
                count(*) FILTER (WHERE cache_hit)::float8 / nullif(count(*) FILTER (WHERE cache_status <> 'bypass'), 0) AS cache_hit_rate,
                ${percentile(0.5, 'latency_ms')} AS p50_ms,
                ${percentile(0.95, 'latency_ms')} AS p95_ms,
                ${percentile(0.95, 'overhead_ms')} AS overhead_p95_ms
         FROM traces WHERE ${VISIBLE} AND created_at >= now() - $3::interval`,
        scope,
      ),
      // Every step gets a row, so a quiet hour is a gap in the chart and not a straight line across it.
      this.traces.query<Activity['timeline']>(
        `WITH steps AS (
           SELECT generate_series(date_bin($4::interval, now() - $3::interval, $5), now(), $4::interval) AS at
         ), found AS (
           SELECT date_bin($4::interval, created_at, $5) AS at, count(*)::int AS requests,
                  count(*) FILTER (WHERE outcome = 'failed')::int AS failed,
                  ${percentile(0.5, 'latency_ms')} AS p50_ms, ${percentile(0.95, 'latency_ms')} AS p95_ms
           FROM traces WHERE ${VISIBLE} AND created_at >= now() - $3::interval GROUP BY 1
         )
         SELECT at, coalesce(requests, 0) AS requests, coalesce(failed, 0) AS failed, p50_ms, p95_ms
         FROM steps LEFT JOIN found USING (at) ORDER BY at`,
        [...scope, step, '2026-01-01T00:00:00+05:30'],
      ),
      // Money always comes from the ledger, so it agrees with the budgets.
      this.traces.query<Activity['spend']>(
        `SELECT team_id, coalesce(teams.name, 'Deleted team') AS team, cost_inr, requests
         FROM (SELECT team_id, sum(cost_inr)::float8 AS cost_inr, count(*)::int AS requests
               FROM usage_ledger WHERE ${VISIBLE} AND created_at >= now() - $3::interval GROUP BY team_id) AS spend
         LEFT JOIN teams ON teams.id = team_id ORDER BY cost_inr DESC`,
        scope,
      ),
    ]);
    return { totals: { ...totals, cost_inr: spend.reduce((sum, { cost_inr }) => sum + cost_inr, 0) }, timeline, spend };
  }
}
