import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * ok: answered. failed: our fault or the provider's. limited: over a limit or budget.
 * rejected: the caller's mistake. client_left: the caller hung up.
 */
export type TraceOutcome = 'ok' | 'failed' | 'limited' | 'rejected' | 'client_left';

export interface TraceAttempt {
  phase?: 'classify' | 'answer' | 'repair';
  cost_inr?: number;
  tokens?: number;
  provider: string;
  model: string;
  /** "ok", "skipped" when the breaker is open, or why it failed. */
  result: string;
  /** HTTP status of the provider, when it sent one. */
  status: number | null;
  /** Counted from the start of the request. */
  start_ms: number;
  duration_ms: number;
}

/**
 * What happened to one request. It holds no text from the customer or the AI,
 * so private data cannot leak through it.
 */
@Entity('traces')
export class Trace {
  @PrimaryColumn({ type: 'uuid' })
  request_id: string;

  @Column({ type: 'uuid', nullable: true })
  prompt_id?: string | null;

  @Column({ type: 'integer', nullable: true })
  prompt_version?: number | null;

  @Column({ type: 'text', default: 'api' })
  source?: string;

  @Column({ type: 'uuid', nullable: true })
  experiment_id?: string | null;

  @Column({ type: 'text', nullable: true })
  variant?: string | null;

  @Column({ type: 'uuid', nullable: true })
  parent_request_id?: string | null;

  @Column({ type: 'boolean', nullable: true })
  output_agrees?: boolean | null;

  @Column({ type: 'uuid' })
  team_id: string;

  @Column({ type: 'uuid' })
  key_id: string;

  @Column({ type: 'timestamptz' })
  created_at: Date | string;

  @Column({ type: 'text' })
  outcome: TraceOutcome;

  @Column({ type: 'integer' })
  status: number;

  @Column({ type: 'text', nullable: true })
  error_code: string | null;

  @Column({ type: 'boolean' })
  stream: boolean;

  @Column({ type: 'text', nullable: true })
  route: string | null;

  @Column({ type: 'text', nullable: true })
  provider: string | null;

  @Column({ type: 'text', nullable: true })
  model: string | null;

  @Column({ type: 'boolean' })
  fallback: boolean;

  @Column({ type: 'boolean' })
  cache_hit: boolean;

  @Column({ type: 'text', default: 'bypass' })
  cache_status?: 'hit' | 'miss' | 'bypass';

  @Column({ type: 'integer' })
  prompt_tokens: number;

  @Column({ type: 'integer' })
  completion_tokens: number;

  @Column({ type: 'integer' })
  total_tokens: number;

  @Column({ type: 'numeric' })
  cost_inr: number;

  /** Until the last byte was ready. */
  @Column({ type: 'integer' })
  latency_ms: number;

  /** Only for streams. */
  @Column({ type: 'integer', nullable: true })
  first_token_ms: number | null;

  /** The gateway's own share of the time before the answer. Null when nothing answered. */
  @Column({ type: 'real', nullable: true })
  overhead_ms: number | null;

  @Column({ type: 'jsonb' })
  attempts: TraceAttempt[];
}
