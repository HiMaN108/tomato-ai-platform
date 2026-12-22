// M3: rate limits and budgets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chat, createTeam, user, unique } from '../lib/client.mjs';

const ask = (key) => chat(key, { messages: user(`Say ok ${unique()}`) });

test('requests above the rpm limit get a clear 429', async () => {
  const key = await createTeam({ rpm: 3 });
  const results = [];
  for (let i = 0; i < 5; i++) results.push(await ask(key));
  assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 429, 429]);
  assert.equal(results[3].json.error.code, 'rate_limit_exceeded');
  assert.ok(Number(results[3].headers.get('retry-after')) > 0, 'missing Retry-After');
});

test('the rpm limit holds for simultaneous requests', async () => {
  const key = await createTeam({ rpm: 3 });
  const results = await Promise.all(Array.from({ length: 10 }, () => ask(key)));
  assert.equal(results.filter((r) => r.status === 200).length, 3);
  assert.equal(results.filter((r) => r.status === 429).length, 7);
});

test('an exhausted INR budget gets a clear 429', async () => {
  const key = await createTeam({ budget_inr: 0.0001 });
  let last;
  for (let i = 0; i < 5; i++) if ((last = await ask(key)).status === 429) break;
  assert.equal(last.status, 429, last.text);
  assert.equal(last.json.error.code, 'budget_exceeded');
});

test('one team reaching its limit does not affect another', async () => {
  const [a, b] = [await createTeam({ rpm: 1 }), await createTeam({ rpm: 5 })];
  await ask(a);
  assert.equal((await ask(a)).status, 429);
  assert.equal((await ask(b)).status, 200);
});
