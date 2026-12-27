import { summarize } from './evaluations.service.js';

it('counts failures against accuracy, but not as successful response time', () => {
  const ok = { version: 1, model: 'a', state: 'finished', correct: true, latency_ms: 100, cost_inr: 0.1 };
  const [first, second] = summarize([
    ok, { ...ok, state: 'failed', correct: null, latency_ms: null }, { ...ok, version: 2, state: 'queued', cost_inr: 0 },
  ]);
  expect(first).toMatchObject({ accuracy: 0.5, failed: 1, latency_ms: 100, cost_inr: 0.2 });
  expect(second).toMatchObject({ accuracy: null, attempted: 0, latency_ms: null, cost_inr: 0 });
});
