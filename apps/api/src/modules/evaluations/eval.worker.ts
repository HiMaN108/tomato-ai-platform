import { Injectable, type OnApplicationBootstrap, type BeforeApplicationShutdown } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApiKeysService } from '../api-keys/api-keys.service.js';
import { GatewayService } from '../gateway/gateway.service.js';
import { toOpenAiError } from '../gateway/openai-error.js';
import { LimitError } from '../limits/limit.error.js';
import { Redactor } from '../guardrails/redact.js';
import type { Variables } from '../prompts/template.js';

type Job = {
  run_id: string; team_id: string; request_id: string; model: string; name: string;
  version: number; variables: Variables; expected: string;
};

const key = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

@Injectable()
export class EvalWorker implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private readonly stop = new AbortController();

  constructor(private readonly db: DataSource, private readonly gateway: GatewayService, private readonly keys: ApiKeysService) {}

  onApplicationBootstrap(): void {
    if (process.env.EVAL_WORKER === 'off') return;
    this.timer = setInterval(() => {
      if (this.running) return;
      this.running = this.drain().catch(() => console.error(JSON.stringify({ event: 'eval_worker_failed' })))
        .finally(() => { this.running = undefined; });
    }, 750);
  }

  async beforeApplicationShutdown(): Promise<void> {
    clearInterval(this.timer);
    this.stop.abort();
    await this.running;
  }

  private async drain(): Promise<void> {
    // A crash can happen after a paid response. Never silently bill that example a second time.
    await this.db.query(`UPDATE eval_results SET state='failed',error_code='worker_interrupted',finished_at=now()
      WHERE state='running' AND started_at < now() - interval '3 minutes'`);
    while (!this.stop.signal.aborted) {
      const [job] = await this.db.query<Job[]>(`
        WITH candidate AS (
          SELECT e.request_id FROM eval_results e JOIN eval_runs r ON r.id=e.run_id
          WHERE e.state='queued' AND r.cancelled_at IS NULL AND (r.resume_at IS NULL OR r.resume_at <= now())
          ORDER BY e.created_at, position, version, model LIMIT 1 FOR UPDATE OF e SKIP LOCKED
        ), claimed AS (
          UPDATE eval_results SET state='running',started_at=now()
          WHERE request_id IN (SELECT request_id FROM candidate) RETURNING *
        )
        SELECT e.request_id,e.run_id,r.team_id,e.model,p.name,e.version,i.variables,i.expected
        FROM claimed e JOIN eval_runs r ON r.id=e.run_id JOIN prompts p ON p.id=r.prompt_id
        JOIN dataset_items i ON i.dataset_id=r.dataset_id AND i.position=e.position`);
      if (!job) return;
      await this.perform(job);
    }
  }

  private async defer(job: Job, seconds: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Serialize with cancel. A new trace ID keeps the earlier refusal visible.
      const [run] = await tx.query<{ cancelled_at: Date | null; expired: boolean }[]>(
        `SELECT cancelled_at, created_at < now() - interval '24 hours' AS expired
         FROM eval_runs WHERE id=$1 FOR UPDATE`, [job.run_id],
      );
      if (!run) return;
      if (run.cancelled_at || run.expired) {
        await tx.query(
          `UPDATE eval_results SET state=$2, error_code=$3, finished_at=now() WHERE request_id=$1 AND state='running'`,
          [job.request_id, run.cancelled_at ? 'cancelled' : 'failed', run.cancelled_at ? null : 'rate_limit_exceeded'],
        );
        return;
      }
      await tx.query(
        `UPDATE eval_runs SET resume_at=greatest(resume_at,now()+make_interval(secs=>$2)) WHERE id=$1`,
        [job.run_id, seconds],
      );
      await tx.query(
        `UPDATE eval_results SET state='queued',request_id=gen_random_uuid(),started_at=NULL WHERE request_id=$1 AND state='running'`,
        [job.request_id],
      );
    });
  }

  private async perform(job: Job): Promise<void> {
    const startedAt = performance.now();
    const { request_id, team_id, model, version, variables, name } = job;
    let result;
    try {
      const caller = await this.keys.workspaceCaller(team_id);
      result = await this.gateway.complete({
        model, messages: [], prompt: { name, version, variables }, temperature: 0, max_tokens: 512, cache: false,
      }, {
        requestId: request_id, startedAt, caller, chaos: new Set(), source: 'evaluation', exactModel: true,
        client: AbortSignal.any([this.stop.signal, AbortSignal.timeout(90_000)]),
      });
    } catch (error) {
      // Only retry a refusal at admission. A provider may have charged for any later failure.
      if (error instanceof LimitError && error.code === 'rate_limit_exceeded') {
        await this.defer(job, Number(error.headers['retry-after']));
        return;
      }
      const code = toOpenAiError(error).code;
      await this.db.query(`UPDATE eval_results SET state='failed',error_code=$2,finished_at=now()
        WHERE request_id=$1 AND state='running'`, [request_id, code]);
      return;
    }
    const content = result.value.choices[0].message.content;
    const output = typeof content === 'string' ? content : '';
    const correct = key(output) === key(job.expected);
    const safe = new Redactor().text(output).replaceAll('\0', '').slice(0, 4000);
    await this.db.query(
      `UPDATE eval_results SET state='finished',output=$2,correct=$3,latency_ms=$4,cost_inr=$5,finished_at=now()
       WHERE request_id=$1 AND state='running'`,
      [request_id, safe, correct, Math.round(performance.now() - startedAt), result.costInr],
    );
  }
}
