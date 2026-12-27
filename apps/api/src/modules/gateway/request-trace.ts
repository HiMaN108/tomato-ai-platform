import type { Assignment } from '../experiments/assignment.js';
import type { Usage } from './chat.types.js';
import type { Trace, TraceAttempt, TraceOutcome } from '../traces/trace.entity.js';
import type { CallContext } from './gateway.service.js';
import { toOpenAiError } from './openai-error.js';
import { ProviderError } from './providers/provider-client.js';
import type { Attempt, Outcome } from './routing/router.js';

const CLIENT_LEFT = 499; // the usual code for this in server logs; the client never sees it

/** Collects what happens to one request. It is given no message text at all. */
export class RequestTrace {
  assignment?: Assignment;
  agrees?: boolean;
  prompt?: { id: string; version: number };
  cache: 'hit' | 'miss' | 'bypass' = 'bypass';
  private readonly attempts: TraceAttempt[] = [];
  private readonly startedAt: number;
  private readonly createdAt: string;
  private phase: TraceAttempt['phase'] = 'answer';
  private route: string | null = null;
  private outcome?: Outcome<unknown>;
  private answeredMs = 0;

  constructor(
    private readonly context: CallContext,
    private readonly stream: boolean,
  ) {
    this.assignment = context.shadow;
    this.startedAt = context.startedAt;
    this.createdAt = new Date(performance.timeOrigin + context.startedAt).toISOString();
  }

  routed(route: string): void {
    this.route = route;
  }

  stage(phase: TraceAttempt['phase']): void {
    this.phase = phase;
  }

  charged(tokens: number, cost: number): void {
    const attempt = this.attempts.at(-1);
    if (attempt?.result === 'ok') Object.assign(attempt, { tokens, cost_inr: cost });
  }

  readonly attempted = ({ target, result, status, startedAt, ms }: Attempt): void => {
    this.attempts.push({
      phase: this.phase,
      provider: target.provider.name,
      model: target.model,
      result,
      status,
      start_ms: Math.round(startedAt - this.startedAt),
      duration_ms: Math.round(ms),
    });
  };

  /** A provider answered: with everything, or with the first piece of a stream. */
  answered(outcome: Outcome<unknown>): void {
    this.outcome = outcome;
    this.answeredMs = performance.now() - this.startedAt;
  }

  finish(outcome: Extract<TraceOutcome, 'ok' | 'client_left' | 'failed'>, usage: Usage, costInr: number): Trace {
    return this.build({
      outcome,
      status: outcome === 'client_left' ? CLIENT_LEFT : 200,
      error_code: outcome === 'failed' ? 'stream_interrupted' : null,
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      total_tokens: usage.total_tokens,
      cost_inr: costInr,
    });
  }

  fail(error: unknown): Trace {
    if (error instanceof ProviderError && error.reason === 'client_left') return this.build({ outcome: 'client_left', status: CLIENT_LEFT });
    const { status, code } = toOpenAiError(error);
    const outcome = status === 429 ? 'limited' : status >= 500 ? 'failed' : 'rejected';
    return this.build({ outcome, status, error_code: code });
  }

  private build(result: Pick<Trace, 'outcome' | 'status'> & Partial<Trace>): Trace {
    const { context, outcome } = this;
    return {
      request_id: context.requestId,
      prompt_id: this.prompt?.id ?? null,
      prompt_version: this.prompt?.version ?? null,
      source: context.source ?? 'api',
      experiment_id: this.assignment?.experiment.id ?? null,
      variant: this.assignment?.variant ?? null,
      parent_request_id: this.assignment?.parentId ?? null,
      output_agrees: this.agrees ?? null,
      team_id: context.caller.teamId,
      key_id: context.caller.keyId,
      created_at: this.createdAt,
      error_code: null,
      stream: this.stream,
      route: this.route,
      provider: this.cache === 'hit' ? 'cache' : outcome?.target.provider.name ?? null,
      model: outcome?.target.model ?? null,
      fallback: outcome?.fallback ?? false,
      cache_hit: this.cache === 'hit',
      cache_status: this.cache,
      prompt_tokens: 0,
      completion_tokens: 0,
      total_tokens: 0,
      cost_inr: 0,
      latency_ms: Math.round(performance.now() - this.startedAt),
      first_token_ms: outcome && this.stream ? Math.round(this.answeredMs) : null,
      overhead_ms: outcome ? Math.max(0, this.answeredMs - outcome.providerMs) : null,
      attempts: this.attempts,
      ...result,
    };
  }
}
