import { ProviderError } from '../gateway/providers/provider-client.js';
import { waitFor } from './eval-wait.js';

const failure = (status: number | null, reason: 'http' | 'timeout' | 'unavailable', retryAfterMs?: number) =>
  new ProviderError('groq', { status, reason, message: '', retryAfterMs });

it('waits as long as a busy provider asks, within a minute', () => {
  expect(waitFor(failure(429, 'http', 2400))).toMatchObject({ seconds: 3 });
  expect(waitFor(failure(429, 'http', 3_600_000))).toMatchObject({ seconds: 60 });
  expect(waitFor(failure(429, 'http'))).toMatchObject({ seconds: 10 });
});

it('waits for a paused model, even when the pause has just ended', () => {
  expect(waitFor(failure(null, 'unavailable', 0))).toMatchObject({ seconds: 1 });
});

it('never repeats a call that the provider may have charged for', () => {
  expect(waitFor(failure(null, 'timeout'))).toBeUndefined();
  expect(waitFor(failure(500, 'http'))).toBeUndefined();
  expect(waitFor(new Error('bug'))).toBeUndefined();
});
