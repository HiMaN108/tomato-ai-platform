import { ProviderError } from '../gateway/providers/provider-client.js';
import { LimitError } from '../limits/limit.error.js';

export interface Wait {
  seconds: number;
  /** After this the example is marked failed, so a run can never wait forever. */
  giveUpHours: number;
  code: string;
}

/**
 * Says how long to wait before trying an example again, or nothing when it must count as failed.
 * Only refusals that no provider charged for are safe to repeat.
 */
export function waitFor(error: unknown): Wait | undefined {
  if (error instanceof LimitError && error.code === 'rate_limit_exceeded') {
    return { seconds: Number(error.headers['retry-after']), giveUpHours: 24, code: 'rate_limit_exceeded' };
  }
  // The provider asked us to slow down, or our breaker is resting the model. Neither says anything about its answers.
  if (error instanceof ProviderError && (error.status === 429 || error.reason === 'unavailable')) {
    const seconds = Math.ceil((error.retryAfterMs ?? 10_000) / 1000);
    return { seconds: Math.min(Math.max(seconds, 1), 60), giveUpHours: 1, code: 'provider_rate_limited' };
  }
}
