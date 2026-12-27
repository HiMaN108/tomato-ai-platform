// Uses the real Redis from docker compose (database 15), because the Lua scripts are what matters here.
import { randomUUID } from 'node:crypto';
import { Redis } from 'ioredis';
import { istPeriod } from '../../common/ist.js';
import type { UsageEntry } from '../usage/usage-entry.entity.js';
import { USAGE_STREAM } from '../usage/usage.consumer.js';
import type { UsageService } from '../usage/usage.service.js';
import { LimitsService, type Limited } from './limits.service.js';

const model = { model: 'm', usdPerMillion: { input: 1, output: 1 }, quality: 1, typicalMs: 1, provider: { name: 'groq' } };
// With $1 per million tokens and ₹100 per dollar, 10,000 tokens cost ₹1.
const tokens = (n: number) => ({ prompt_tokens: n, completion_tokens: 0, total_tokens: n });
const ONE_RUPEE = tokens(10_000);

const prefix = `tomato-test:${randomUUID()}:`;
const redis = new Redis('redis://localhost:6380/15', { keyPrefix: prefix, maxRetriesPerRequest: 0, enableOfflineQueue: true });
let recorded: UsageEntry[];
let spent: { spent_inr: number; spent_tokens: number };
let today: number;
const usage = {
  monthOf: () => Promise.resolve(spent),
  todayInr: () => Promise.resolve(today),
  record: (entries: UsageEntry[]) => { recorded.push(...entries); return Promise.resolve(); },
} as unknown as UsageService;

const service = (client = redis) => new LimitsService(client, { usdInr: 100, dailyCapInr: 1000 }, usage);
let limits: LimitsService;
let team: Limited;
const admit = (more: Partial<Limited> = {}, estimate = ONE_RUPEE, on = limits) => on.admit(randomUUID(), { ...team, ...more }, model, estimate);

async function clearTestKeys(): Promise<void> {
  const names = (await redis.keys(`${prefix}*`)).map((key) => key.slice(prefix.length));
  if (names.length) await redis.unlink(...names);
}

beforeEach(async () => {
  await clearTestKeys();
  recorded = [];
  spent = { spent_inr: 0, spent_tokens: 0 };
  today = 0;
  limits = service();
  team = { teamId: randomUUID(), keyId: randomUUID(), rpm: 100, budgetInr: null, budgetTokens: null };
});
afterAll(async () => {
  await clearTestKeys();
  redis.disconnect();
});

it('admits exactly the allowed number when 20 requests arrive together', async () => {
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => admit({ rpm: 5 })));
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
  const refused = results.find((r) => r.status === 'rejected')?.reason as { code: string; headers: Record<string, string> };
  expect(refused.code).toBe('rate_limit_exceeded');
  expect(Number(refused.headers['retry-after'])).toBeGreaterThan(50);
});

it('counts requests per key, not per team', async () => {
  await admit({ rpm: 1 });
  await expect(admit({ rpm: 1 })).rejects.toMatchObject({ code: 'rate_limit_exceeded' });
  await expect(admit({ rpm: 1, keyId: randomUUID() })).resolves.toMatchObject({ remaining: 0 });
});

it('counts running requests against the budget, so a burst cannot overspend', async () => {
  const results = await Promise.allSettled(Array.from({ length: 10 }, () => admit({ budgetInr: 3 })));
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
});

it('charges the real usage in place of the estimate, and queues one ledger event', async () => {
  const ticket = await admit({ budgetInr: 2 });
  await limits.settle(ticket, model, tokens(5000), false); // ₹0.50
  await admit({ budgetInr: 2 }); // 0.50 + 1 held
  await admit({ budgetInr: 2 }); // 1.50 + 1 held
  await expect(admit({ budgetInr: 2 })).rejects.toMatchObject({ code: 'budget_exceeded' });

  const [[, [, event]]] = await redis.xrange(USAGE_STREAM, '-', '+');
  expect(JSON.parse(event)).toMatchObject({ request_id: ticket.requestId, team_id: team.teamId, cost_inr: 0.5, total_tokens: 5000, usd_inr: 100 });
});

it('gives the budget back when a request fails', async () => {
  const ticket = await admit({ budgetInr: 1 });
  await expect(admit({ budgetInr: 1 })).rejects.toThrow();
  await limits.release(ticket);
  await expect(admit({ budgetInr: 1 })).resolves.toBeDefined();
});

it('gives the budget back when a gateway crashed long ago', async () => {
  await redis.zadd(`held:${team.teamId}`, Date.now() - 60_000, `crashed:${100_000_000}:1`);
  await expect(admit({ budgetInr: 1 })).resolves.toBeDefined();
});

it('enforces a token budget and a zero budget', async () => {
  await admit({ budgetTokens: 10_000 });
  await expect(admit({ budgetTokens: 10_000 })).rejects.toMatchObject({ code: 'budget_exceeded' });
  await expect(admit({ budgetInr: 0, teamId: randomUUID() })).rejects.toMatchObject({ code: 'budget_exceeded' });
});

it('reads earlier spend from Postgres when Redis is empty', async () => {
  spent = { spent_inr: 5, spent_tokens: 0 };
  await expect(admit({ budgetInr: 5 })).rejects.toMatchObject({ code: 'budget_exceeded' });
});

it('stops everyone at the daily cap', async () => {
  today = 1000;
  await expect(admit()).rejects.toMatchObject({ code: 'daily_cap_reached' });
});

it('holds and releases the shared daily cap across different teams', async () => {
  today = 998;
  const all = await Promise.allSettled(Array.from({ length: 15 }, () => admit({ teamId: randomUUID() })));
  const tickets = all.flatMap((entry) => entry.status === 'fulfilled' ? [entry.value] : []);
  expect(tickets).toHaveLength(2);
  await limits.release(tickets[0]);
  await limits.release(tickets[0]);
  await limits.settle(tickets[1], model, tokens(5000), false);
  await admit();
  await admit();
  await expect(admit()).rejects.toMatchObject({ code: 'daily_cap_reached' });
});

it('reclaims an abandoned global reservation even if the original team never returns', async () => {
  today = 999;
  const { reservation } = await admit();
  await redis.zadd('held:all', Date.now() - 60_000, reservation);
  await expect(admit({ teamId: randomUUID() })).resolves.toBeDefined();
});

describe('without Redis', () => {
  const dead = new Redis('redis://127.0.0.1:1', { maxRetriesPerRequest: 0, enableOfflineQueue: false, retryStrategy: () => null });
  dead.on('error', () => {});

  it('still holds estimated spend for concurrent calls on the same process', async () => {
    const offline = service(dead);
    const [first, next] = await Promise.allSettled([admit({ budgetInr: 1 }, ONE_RUPEE, offline), admit({ budgetInr: 1 }, ONE_RUPEE, offline)]);
    expect(first.status).toBe('fulfilled');
    expect(next.status).toBe('rejected');
    if (first.status === 'fulfilled') await offline.release(first.value);
    await expect(admit({ budgetInr: 1 }, ONE_RUPEE, offline)).resolves.toBeDefined();
  });

  it('keeps answering, still limits, and writes usage straight to Postgres', async () => {
    const offline = service(dead);
    const ticket = await admit({ rpm: 2 }, ONE_RUPEE, offline);
    await admit({ rpm: 2 }, ONE_RUPEE, offline);
    await expect(admit({ rpm: 2 }, ONE_RUPEE, offline)).rejects.toMatchObject({ code: 'rate_limit_exceeded' });
    await offline.settle(ticket, model, ONE_RUPEE, false);
    expect(recorded).toMatchObject([{ request_id: ticket.requestId, cost_inr: 1 }]);
    spent = { spent_inr: 1, spent_tokens: 0 };
    await expect(admit({ budgetInr: 1, keyId: randomUUID() }, ONE_RUPEE, offline)).rejects.toMatchObject({ code: 'budget_exceeded' });
  });
});

it('uses the Indian calendar', () => {
  // 18:30 UTC is midnight in India
  expect(istPeriod(Date.parse('2026-12-31T18:29:59Z'))).toMatchObject({ month: '2026-12', day: '2026-12-31' });
  expect(istPeriod(Date.parse('2026-12-31T18:30:00Z'))).toMatchObject({ month: '2027-01', monthStart: new Date('2026-12-31T18:30:00Z') });
});
