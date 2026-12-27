import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Router } from '../gateway/routing/router.js';
import { assertText, parseVariables, render, type PromptVersion, type Variables } from '../prompts/template.js';
import type { SaveDatasetDto, StartRunDto } from './lab.dto.js';

export interface Item {
  position: number;
  variables: Variables;
  expected: string;
}

@Injectable()
export class EvaluationsService {
  constructor(private readonly db: DataSource, private readonly router: Router) {}

  datasets(teamId: string) {
    return this.db.query(
      `SELECT d.id,d.name,d.created_at,count(*)::int AS size
       FROM datasets d JOIN dataset_items i ON d.id=i.dataset_id WHERE d.team_id=$1
       GROUP BY d.id ORDER BY d.created_at DESC`, [teamId],
    );
  }

  async items(teamId: string, id: string): Promise<Item[]> {
    const rows = await this.db.query<Item[]>(
      `SELECT i.position,i.variables,i.expected FROM datasets d JOIN dataset_items i ON d.id=i.dataset_id
       WHERE d.team_id=$1 AND d.id=$2 ORDER BY i.position`, [teamId, id],
    );
    if (!rows.length) throw new NotFoundException('Dataset unavailable');
    return rows;
  }

  async saveDataset(teamId: string, dto: SaveDatasetDto) {
    assertText(dto.name, 80, 'dataset name');
    const items = dto.items.map(({ variables, expected }, i) => {
      assertText(expected, 2000, `expected answer on row ${i + 1}`);
      return { position: i + 1, variables: parseVariables(variables, true), expected: expected.trim() };
    });
    return this.db.transaction(async (tx) => {
      const [dataset] = await tx.query<{ id: string }[]>(
        'INSERT INTO datasets (team_id,name) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id', [teamId, dto.name.trim()],
      );
      if (!dataset) throw new ConflictException('Choose a new dataset name');
      await tx.query(
        `INSERT INTO dataset_items SELECT $1,position,variables,expected
         FROM jsonb_to_recordset($2::jsonb) AS i(position integer,variables jsonb,expected text)`, [dataset.id, JSON.stringify(items)],
      );
      return dataset;
    });
  }

  async start(teamId: string, { prompt_id, dataset_id, versions, models }: StartRunDto) {
    if (models.some((model) => !this.router.targets.some((t) => t.model === model))) throw new BadRequestException('Choose two available models');
    const [templates, items] = await Promise.all([
      this.db.query<PromptVersion[]>(
        `SELECT v.* FROM prompts p JOIN prompt_versions v ON v.prompt_id=p.id
         WHERE p.team_id=$1 AND p.id=$2 AND version=ANY($3::int[])`, [teamId, prompt_id, versions],
      ),
      this.items(teamId, dataset_id),
    ]);
    if (templates.length !== 2) throw new NotFoundException('Choose two versions of the same prompt');
    for (const { variables } of items) {
      for (const template of templates) render(template, variables);
    }
    return this.db.transaction(async (tx) => {
      // Serialize admission within a team so a double click cannot start two paid runs.
      await tx.query('SELECT id FROM teams WHERE id=$1 FOR UPDATE', [teamId]);
      const pending = await tx.query(
        `SELECT 1 FROM eval_results e JOIN eval_runs r ON e.run_id=r.id
         WHERE team_id=$1 AND e.state IN ('queued','running') LIMIT 1`, [teamId],
      );
      if (pending.length) throw new ConflictException('A comparison is already running for this team');
      const [run] = await tx.query<{ id: string }[]>(
        'INSERT INTO eval_runs(team_id,prompt_id,dataset_id) VALUES ($1,$2,$3) RETURNING id', [teamId, prompt_id, dataset_id],
      );
      await tx.query(
        `INSERT INTO eval_results(run_id,position,version,model)
         SELECT $1,position,version,model FROM dataset_items
         CROSS JOIN unnest($2::int[]) AS version CROSS JOIN unnest($3::text[]) AS model
         WHERE dataset_id=$4`, [run.id, versions, models, dataset_id],
      );
      return run;
    });
  }

  runs(teamId: string) {
    return this.db.query(
      `SELECT r.id,r.created_at,r.prompt_id,p.name AS prompt,d.name AS dataset,r.cancelled_at,CASE WHEN r.resume_at>now() THEN r.resume_at END AS resume_at,
       count(*)::int AS total, count(*) FILTER (WHERE e.state IN ('queued','running'))::int AS pending,
       count(*) FILTER (WHERE e.state='failed')::int AS failed
       FROM eval_runs r JOIN prompts p ON p.id=r.prompt_id JOIN datasets d ON d.id=r.dataset_id
       JOIN eval_results e ON e.run_id=r.id WHERE r.team_id=$1
       GROUP BY r.id,p.name,d.name ORDER BY r.created_at DESC LIMIT 30`, [teamId],
    );
  }

  async report(teamId: string, runId: string) {
    // Compute the summary and item details from a single snapshot, even while a worker is writing.
    const rows = await this.db.query<Result[]>(
      `SELECT e.request_id,e.version,e.model,e.position,e.state,e.output,e.correct,e.latency_ms,
              coalesce(e.cost_inr,t.cost_inr,0)::float8 AS cost_inr,e.error_code,i.expected,i.variables
       FROM eval_runs r JOIN eval_results e ON e.run_id=r.id
       JOIN dataset_items i ON i.dataset_id=r.dataset_id AND i.position=e.position
       LEFT JOIN traces t ON t.request_id=e.request_id AND t.team_id=r.team_id
       WHERE r.team_id=$1 AND r.id=$2 ORDER BY e.version,e.model,i.position`, [teamId, runId],
    );
    if (!rows.length) throw new NotFoundException('Comparison unavailable');
    return { summary: summarize(rows), rows };
  }

  async cancel(teamId: string, id: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [run] = await tx.query('SELECT id FROM eval_runs WHERE team_id=$1 AND id=$2 FOR UPDATE', [teamId, id]);
      if (!run) throw new NotFoundException('Comparison unavailable');
      await tx.query(
        `UPDATE eval_runs SET cancelled_at=now(),resume_at=NULL WHERE id=$1 AND cancelled_at IS NULL
         AND EXISTS(SELECT 1 FROM eval_results WHERE run_id=$1 AND state IN ('queued','running'))`, [id],
      );
      await tx.query(`UPDATE eval_results SET state='cancelled',finished_at=now() WHERE run_id=$1 AND state='queued'`, [id]);
    });
  }
}

export interface Result {
  model: string;
  version: number;
  state: string;
  correct: boolean | null;
  latency_ms: number | null;
  cost_inr: number;
}

export function summarize(rows: Result[]) {
  const groups = new Map<string, Result[]>();
  for (const row of rows) {
    const key = `${row.version}/${row.model}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  return Array.from(groups.values(), (all) => {
    const completed = all.filter((r) => r.state === 'finished');
    const failed = all.filter((r) => r.state === 'failed').length;
    const attempted = completed.length + failed;
    return {
      version: all[0].version, model: all[0].model,
      attempted, failed, total: all.length,
      accuracy: attempted ? completed.filter((r) => r.correct).length / attempted : null,
      latency_ms: completed.length ? Math.round(completed.reduce((n, r) => n + r.latency_ms!, 0) / completed.length) : null,
      cost_inr: all.reduce((n, r) => n + r.cost_inr, 0),
    };
  });
}
