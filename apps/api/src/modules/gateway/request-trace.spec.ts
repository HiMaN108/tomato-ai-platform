import { NotFoundException } from '@nestjs/common';
import { rateLimited } from '../limits/limit.error.js';
import type { CallContext } from './gateway.service.js';
import type { Target } from './providers/catalogue.js';
import { ProviderError } from './providers/provider-client.js';
import { RequestTrace } from './request-trace.js';

const target = { model: 'm', provider: { name: 'groq' } } as Target;
const context = { requestId: 'r', caller: { teamId: 't', keyId: 'k' } } as CallContext;
const start = (stream = false) => new RequestTrace({ ...context, startedAt: performance.now() - 100 }, stream);
const usage = { prompt_tokens: 3, completion_tokens: 4, total_tokens: 7 };
const providerError = (reason: 'http' | 'client_left', status: number | null) => new ProviderError('groq', { status, reason, message: 'secret text' });

it('separates the gateway share of the time from the provider share', () => {
  const trace = start(true);
  trace.routed('cheapest');
  trace.answered({ target, value: null, fallback: true, providerMs: 90 });
  const result = trace.finish('ok', usage, 0.5);
  expect(result).toMatchObject({ outcome: 'ok', status: 200, route: 'cheapest', provider: 'groq', fallback: true, cost_inr: 0.5, ...usage });
  expect(result.overhead_ms).toBeGreaterThanOrEqual(10);
  expect(result.overhead_ms).toBeLessThan(40);
  expect(result.first_token_ms).toBeGreaterThanOrEqual(100);
});

it('keeps failed attempts, in order', () => {
  const trace = start();
  trace.attempted({ target, result: 'http', status: 503, startedAt: performance.now(), ms: 20 });
  trace.attempted({ target, result: 'ok', status: 200, startedAt: performance.now(), ms: 30 });
  expect(trace.finish('ok', usage, 0).attempts).toMatchObject([{ result: 'http', status: 503, duration_ms: 20 }, { result: 'ok' }]);
});

it.each([
  [rateLimited(3, 1000), 'limited', 429, 'rate_limit_exceeded'],
  [providerError('http', 503), 'failed', 503, 'all_providers_failed'],
  [providerError('http', 400), 'rejected', 400, 'invalid_request'],
  [providerError('client_left', null), 'client_left', 499, null],
  [new NotFoundException('no such model'), 'rejected', 404, 'not_found'],
  [new Error('bug'), 'failed', 500, 'internal_error'],
])('sorts %s', (error, outcome, status, error_code) => {
  const result = start().fail(error);
  expect(result).toMatchObject({ outcome, status, error_code, provider: null, overhead_ms: null });
  expect(JSON.stringify(result)).not.toContain('secret text');
});
