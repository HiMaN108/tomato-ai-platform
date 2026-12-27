import { setTimeout as sleep } from 'node:timers/promises';
import { priceOf, type Target } from '../providers/catalogue.js';
import { ProviderError } from '../providers/provider-client.js';
import { CircuitBreaker } from './circuit-breaker.js';
import { resolveRoute, type Policy, type Route } from './policy.js';

export const limits = {
  retryRounds: 2,
  backoffMs: 250,
  /** No new attempt starts after this. */
  totalMs: 30_000,
  defaultCoolDownMs: 10_000,
  maxCoolDownMs: 60_000,
};
const LATENCY_WEIGHT = 0.3;
const LATENCY_FRESH_MS = 5 * 60_000;
const MAX_CHAOS_TEAMS = 1000;

/** Streams are timed to the first chunk, completions to the full answer, so they are kept apart. */
export type CallKind = 'stream' | 'completion';

/** One try at one model, for the trace. */
export interface Attempt {
  target: Target;
  result: 'ok' | 'skipped' | ProviderError['reason'];
  status: number | null;
  /** On the performance.now() clock. */
  startedAt: number;
  ms: number;
}

export interface Call {
  route: Route;
  kind: CallKind;
  teamId: string;
  chaos: Set<string>;
  client: AbortSignal;
  onAttempt?: (attempt: Attempt) => void;
}

export interface Outcome<T> {
  target: Target;
  value: T;
  fallback: boolean;
  /** Time spent on providers, including failed attempts and waits between retries. */
  providerMs: number;
}

type Verdict = 'stop' | 'next' | 'retry';

/**
 * Chooses a model, and moves to the next when one fails.
 * Its state is in memory: each running copy of the gateway learns about failures by itself.
 */
export class Router {
  private readonly breakers = new Map<Target, CircuitBreaker>();
  private readonly chaosBreakers = new Map<string, CircuitBreaker>();
  private readonly latency = new Map<string, { ms: number; at: number }>();

  constructor(readonly targets: Target[]) {
    if (targets.length === 0) throw new Error('Set at least one provider key, for example GROQ_API_KEY');
    for (const target of targets) this.breakers.set(target, new CircuitBreaker());
  }

  get providers(): string[] {
    return [...new Set(this.targets.map(({ provider }) => provider.name))];
  }

  resolve(model: string, policy: Policy, kind: CallKind): Route {
    return resolveRoute(model, policy, this.targets, (target) => this.latencyOf(target, kind));
  }

  health() {
    return this.targets.map((target) => ({
      provider: target.provider.name,
      model: target.model,
      state: this.breakerOf(target).state,
      first_token_ms: Math.round(this.latencyOf(target, 'stream')),
      usd_per_million: priceOf(target),
    }));
  }

  /** A stream that broke after it started. Too late to fall back, but the breaker should know. */
  streamBroke(target: Target): void {
    this.breakerOf(target).failure();
  }

  async run<T>(call: Call, send: (target: Target) => Promise<T>): Promise<Outcome<T>> {
    const startedAt = performance.now();
    const failedProviders = new Set<string>();
    let waiting = call.route.candidates;
    let lastError: ProviderError | undefined;
    let providerMs = 0;

    for (let round = 0; round <= limits.retryRounds && waiting.length > 0; round++) {
      if (round > 0) {
        // Doubling and random, so many waiting requests do not all return at the same moment.
        const delay = limits.backoffMs * 2 ** (round - 1) * (0.5 + Math.random() / 2);
        await sleep(delay, undefined, { signal: call.client }).catch(() => {
          throw new ProviderError('none', { status: null, reason: 'client_left', message: 'The client left during a retry wait' });
        });
        providerMs += delay;
      }
      const retry: Target[] = [];
      let queue = waiting;
      while (queue.length > 0 && performance.now() - startedAt < limits.totalMs) {
        // After a failure, prefer another company: one provider's models often fail together.
        const target = queue.find(({ provider }) => !failedProviders.has(provider.name)) ?? queue[0];
        queue = queue.filter((other) => other !== target);

        const chaos = call.chaos.has(target.provider.name);
        const breaker = chaos ? this.chaosBreakerOf(call.teamId, target) : this.breakerOf(target);
        const attemptAt = performance.now();
        const report = (result: Attempt['result'], status: number | null, ms: number) =>
          call.onAttempt?.({ target, result, status, startedAt: attemptAt, ms });
        if (!breaker.tryAcquire()) {
          report('skipped', null, 0);
          continue;
        }
        try {
          if (chaos) throw new ProviderError(target.provider.name, { status: 503, reason: 'chaos', message: 'Simulated failure' });
          const value = await send(target);
          const ms = performance.now() - attemptAt;
          report('ok', 200, ms);
          breaker.success();
          this.learnLatency(target, call.kind, ms);
          return { target, value, fallback: target !== call.route.candidates[0], providerMs: providerMs + ms };
        } catch (error) {
          providerMs += performance.now() - attemptAt;
          if (!(error instanceof ProviderError)) {
            breaker.release();
            throw error;
          }
          report(error.reason, error.status, performance.now() - attemptAt);
          lastError = error;
          logFailure(error, target);
          const verdict = judge(error, breaker);
          if (verdict === 'stop') throw error;
          if (verdict === 'retry') retry.push(target);
          failedProviders.add(target.provider.name);
        }
      }
      waiting = retry;
    }
    if (lastError) throw lastError;
    const retryAfterMs = Math.min(...call.route.candidates.map((target) => this.breakerOf(target).waitMs));
    throw new ProviderError('all', { status: null, reason: 'unavailable', message: 'Every model is paused after recent failures', retryAfterMs });
  }

  private breakerOf(target: Target): CircuitBreaker {
    return this.breakers.get(target)!;
  }

  /** Simulated failures are counted per team, so a test cannot stop real traffic. */
  private chaosBreakerOf(teamId: string, target: Target): CircuitBreaker {
    const key = `${teamId}:${target.model}`;
    let breaker = this.chaosBreakers.get(key);
    if (!breaker) {
      if (this.chaosBreakers.size >= MAX_CHAOS_TEAMS) this.chaosBreakers.clear();
      this.chaosBreakers.set(key, (breaker = new CircuitBreaker()));
    }
    return breaker;
  }

  /** Old measurements are forgotten, so a model that was once slow gets another chance. */
  private latencyOf(target: Target, kind: CallKind): number {
    const known = this.latency.get(`${kind}:${target.model}`);
    return known && Date.now() - known.at < LATENCY_FRESH_MS ? known.ms : target.typicalMs;
  }

  /** A moving average: recent calls count most, but one slow call does not decide. */
  private learnLatency(target: Target, kind: CallKind, ms: number): void {
    const previous = this.latencyOf(target, kind);
    this.latency.set(`${kind}:${target.model}`, { ms: previous + LATENCY_WEIGHT * (ms - previous), at: Date.now() });
  }
}

// The model wrote an invalid tool call or invalid JSON. Another try often works.
const MODEL_MISTAKES = ['tool_use_failed', 'json_validate_failed'];

/** Tells the breaker what happened, and decides what to do next. */
function judge(error: ProviderError, breaker: CircuitBreaker): Verdict {
  const { status, reason, code, retryAfterMs } = error;
  if (reason === 'client_left') {
    breaker.release();
    return 'stop';
  }
  if (code && MODEL_MISTAKES.includes(code)) {
    breaker.release();
    return 'retry';
  }
  if (status === 429) {
    breaker.coolDown(Math.min(retryAfterMs ?? limits.defaultCoolDownMs, limits.maxCoolDownMs));
    return 'next';
  }
  if (status === 413) {
    breaker.release(); // too long for this model, but another may accept it
    return 'next';
  }
  if (status === 400 || status === 422) {
    breaker.release();
    return 'stop'; // the caller's mistake: every provider would refuse it
  }
  breaker.failure();
  // Other 4xx mean our key, credit or model name is wrong. Waiting does not fix that.
  return status !== null && status < 500 ? 'next' : 'retry';
}

function logFailure({ provider, status, reason }: ProviderError, { model }: Target): void {
  if (reason === 'client_left') return;
  console.warn(JSON.stringify({ event: 'provider_failed', provider, model, status, reason }));
}
