import type { ProviderName, Target } from '../providers/catalogue.js';
import { ProviderError } from '../providers/provider-client.js';
import { parseChaos } from './chaos.js';
import { Router, limits, type Call } from './router.js';

const target = (name: ProviderName, model: string, price: number, quality: number, typicalMs: number): Target => ({
  provider: { name, baseUrl: '', apiKey: '' }, model, usdPerMillion: { input: price, output: price }, quality, typicalMs,
});
const A1 = target('groq', 'a1', 1, 1, 300);
const A2 = target('groq', 'a2', 2, 2, 200);
const B = target('gemini', 'b', 3, 3, 100);
const http = (status: number, more: object = {}) => new ProviderError('x', { status, reason: 'http', message: '', ...more });

let router: Router;
let tried: string[];
const answers = (failures: Record<string, ProviderError | undefined>) => (t: Target) => {
  tried.push(t.model);
  const error = failures[t.model];
  return error ? Promise.reject(error) : Promise.resolve(t.model);
};
const call = (more: Partial<Call> = {}): Call => ({
  route: router.resolve('auto', 'cheapest', 'completion'), kind: 'completion', teamId: 't', chaos: new Set(), client: new AbortController().signal, ...more,
});
const run = async (failures: Record<string, ProviderError | undefined> = {}, more: Partial<Call> = {}) => {
  tried = [];
  return router.run(call(more), answers(failures));
};
const stateOf = (model: string) => router.health().find((h) => h.model === model)?.state;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  limits.backoffMs = 1;
  router = new Router([A1, A2, B]);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('choosing a model', () => {
  const names = (model: string, policy: 'cheapest' | 'fastest' | 'best_quality') =>
    router.resolve(model, policy, 'stream').candidates.map((t) => t.model);

  it('follows the policy', () => {
    expect(names('auto', 'cheapest')).toEqual(['a1', 'a2', 'b']);
    expect(names('no-such-model', 'fastest')).toEqual(['b', 'a2', 'a1']);
    expect(names('auto', 'best_quality')).toEqual(['b', 'a2', 'a1']);
  });

  it('puts a requested model first, and lets a policy name override the team', () => {
    expect(names('b', 'cheapest')).toEqual(['b', 'a1', 'a2']);
    expect(names('fastest', 'cheapest')[0]).toBe('b');
  });
});

describe('fallback', () => {
  it.each([429, 500, 503, 401])('moves to another provider after a %i', async (status) => {
    expect(await run({ a1: http(status) })).toMatchObject({ value: 'b', fallback: true });
    expect(tried).toEqual(['a1', 'b']);
  });

  it("does not repeat the caller's mistake", async () => {
    await expect(run({ a1: http(400) })).rejects.toMatchObject({ status: 400 });
    expect(tried).toEqual(['a1']);
  });

  it('tries again when a model writes an invalid tool call', async () => {
    expect(await run({ a1: http(400, { code: 'tool_use_failed' }) })).toMatchObject({ value: 'b' });
  });

  it('stops when the client has left', async () => {
    const left = new ProviderError('x', { status: null, reason: 'client_left', message: '' });
    await expect(run({ a1: left })).rejects.toBe(left);
    expect(tried).toEqual(['a1']);
  });

  it('stops waiting to retry when the client leaves', async () => {
    limits.backoffMs = 10_000;
    const client = new AbortController();
    const pending = run({ a1: http(500), a2: http(500), b: http(500) }, { client: client.signal });
    setTimeout(() => client.abort(), 20);
    await expect(pending).rejects.toMatchObject({ reason: 'client_left' });
  });

  it('retries after a pause when everything failed, except for 429', async () => {
    await expect(run({ a1: http(500), a2: http(429), b: http(503) })).rejects.toBeInstanceOf(ProviderError);
    expect(tried).toEqual(['a1', 'b', 'a2', 'a1', 'b', 'a1', 'b']);
  });
});

describe('circuit breaker', () => {
  const failFiveTimes = async () => { for (let i = 0; i < 5; i++) await run({ a1: http(500) }); };

  it('opens after five failures, then skips the model', async () => {
    await failFiveTimes();
    expect(stateOf('a1')).toBe('open');
    await run();
    expect(tried).toEqual(['a2']);
  });

  it('lets one probe through after 15 seconds, and closes when it succeeds', async () => {
    await failFiveTimes();
    vi.advanceTimersByTime(15_000);
    expect(stateOf('a1')).toBe('half_open');
    tried = [];
    let finishProbe!: (value: string) => void;
    const probe = router.run(call(), () => new Promise<string>((resolve) => { finishProbe = resolve; }));
    expect(await run()).toMatchObject({ value: 'a2' }); // others do not wait for the probe
    finishProbe('ok');
    await probe;
    expect(stateOf('a1')).toBe('closed');
  });

  it('opens again when the probe fails', async () => {
    await failFiveTimes();
    vi.advanceTimersByTime(15_000);
    await run({ a1: http(500) });
    expect(stateOf('a1')).toBe('open');
  });

  it('stays closed when failures are rare or old', async () => {
    for (let i = 0; i < 10; i++) await run(i % 3 === 0 ? { a1: http(500) } : {});
    expect(stateOf('a1')).toBe('closed');
    vi.advanceTimersByTime(31_000);
    for (let i = 0; i < 4; i++) await run({ a1: http(500) });
    expect(stateOf('a1')).toBe('closed');
  });

  it('pauses a busy provider for as long as it asks', async () => {
    await run({ a1: http(429, { retryAfterMs: 5000 }) });
    expect(stateOf('a1')).toBe('cooling_down');
    vi.advanceTimersByTime(5000);
    expect(stateOf('a1')).toBe('closed');
  });

  it('hears about streams that broke halfway', () => {
    for (let i = 0; i < 5; i++) router.streamBroke(A1);
    expect(stateOf('a1')).toBe('open');
  });

  it('fails fast when every model is paused', async () => {
    for (const t of [A1, A2, B]) for (let i = 0; i < 5; i++) router.streamBroke(t);
    await expect(run()).rejects.toMatchObject({ reason: 'unavailable', retryAfterMs: 15_000 });
    expect(tried).toEqual([]);
  });
});

describe('chaos', () => {
  const chaos = new Set(['groq']);

  it('never calls the failing provider and does not touch real traffic', async () => {
    for (let i = 0; i < 8; i++) {
      expect(await run({}, { chaos })).toMatchObject({ value: 'b', fallback: true });
      expect(tried).toEqual(['b']);
    }
    expect(stateOf('a1')).toBe('closed');
    expect(await run()).toMatchObject({ value: 'a1', fallback: false });
  });

  it('reads the header and rejects unknown names', () => {
    expect(parseChaos('fail-provider=Groq', ['groq', 'gemini'])).toEqual(new Set(['groq']));
    expect(parseChaos(undefined, ['groq'])).toEqual(new Set());
    expect(() => parseChaos('fail-provider=nope', ['groq'])).toThrow('one of: groq');
    expect(() => parseChaos('oops', ['groq'])).toThrow();
  });
});

it('learns which model is fastest', async () => {
  const slowB = router.run({ ...call(), kind: 'stream', route: { name: 'x', candidates: [B] } }, () => new Promise((r) => setTimeout(r, 1200)));
  await slowB;
  expect(router.resolve('auto', 'fastest', 'stream').candidates[0].model).toBe('a2');
});
