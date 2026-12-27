import type { Model } from '../gateway/providers/catalogue.js';
import { costMicroInr, estimateTokens, estimateUsage } from './pricing.js';

const model: Model = { model: 'm', usdPerMillion: { input: 0.17, output: 0.36 }, quality: 1, typicalMs: 1 };
const usage = (prompt_tokens: number, completion_tokens: number, total_tokens = prompt_tokens + completion_tokens) => ({ prompt_tokens, completion_tokens, total_tokens });

it('prices input and output separately, in micro-rupees', () => {
  // (1,000,000 x $0.17 + 1,000,000 x $0.36) / 1M = $0.53, which is ₹49.29 at 93
  expect(costMicroInr(model, usage(1e6, 1e6), 93)).toBe(49_290_000);
  expect(costMicroInr(model, usage(1, 0), 93)).toBe(16); // rounded up from 15.81
});

it('charges hidden reasoning that is counted only in the total', () => {
  expect(costMicroInr(model, usage(10, 5, 100), 93)).toBe(costMicroInr(model, usage(10, 90), 93));
});

it('counts Hindi text as more tokens than its letters suggest', () => {
  expect(estimateTokens('abcd')).toBe(1);
  expect(estimateTokens('नमस्ते')).toBe(5);
});

it('does not hold a huge budget because of a huge max_tokens', () => {
  expect(estimateUsage({ model: 'm', messages: [], max_tokens: 1e9 }).completion_tokens).toBe(500);
  expect(estimateUsage({ model: 'm', messages: [], max_tokens: 20 }).completion_tokens).toBe(20);
});

describe('a price change with a known date', () => {
  const later = { from: '2027-01-01T00:00:00Z', usdPerMillion: { input: 0.34, output: 0.72 } };
  const usage = { prompt_tokens: 1000, completion_tokens: 0, total_tokens: 1000 };
  afterEach(() => vi.useRealTimers());

  it.each([['2026-12-31T23:59:59Z', 17_000], ['2027-01-01T00:00:00Z', 34_000]])('charges the price of the day: %s', (now, cost) => {
    vi.useFakeTimers({ now: new Date(now) });
    expect(costMicroInr({ ...model, later }, usage, 100)).toBe(cost);
  });
});
