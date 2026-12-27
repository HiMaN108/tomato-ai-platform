// M7: one trace per request, metrics, and separation between teams.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { http, chat, createTeam, user, sleep, providers, unique, BASE } from '../lib/client.mjs';

const SECRET = `zebra-${unique()}`;
let key;
before(async () => { key = await createTeam(); });

async function trace(id, k = key) {
  assert.ok(id, 'missing x-tomato-request-id');
  for (let i = 0; i < 40; i++) {
    const r = await http(`/api/traces/${id}`, { key: k });
    if (r.status === 200) return r;
    await sleep(250);
  }
  assert.fail('trace did not appear within 10 seconds');
}
const idOf = (r) => r.headers.get('x-tomato-request-id');

test('a trace agrees with the answer, and holds no message text', async () => {
  const r = await chat(key, { messages: user(`Say hello to ${SECRET}`) });
  assert.equal(r.status, 200, r.text);
  const { json, text } = await trace(idOf(r));
  assert.equal(json.outcome, 'ok');
  assert.equal(json.provider, r.headers.get('x-tomato-provider'));
  assert.equal(json.route, r.headers.get('x-tomato-route'));
  assert.equal(json.model, r.json.model);
  assert.equal(json.cache_hit, false);
  for (const f of ['prompt_tokens', 'completion_tokens', 'total_tokens']) assert.equal(json[f], r.json.usage[f], f);
  assert.ok(json.cost_inr > 0 && json.latency_ms > 0);
  assert.equal(json.attempts.at(-1).result, 'ok');
  assert.ok(!text.includes(SECRET), 'the trace contains message text');
});

test('a stream records time to the first word', async () => {
  const r = await chat(key, { messages: user('Count to ten'), stream: true });
  const { json } = await trace(idOf(r));
  assert.equal(json.stream, true);
  assert.ok(json.first_token_ms > 0 && json.first_token_ms <= json.latency_ms, JSON.stringify(json));
});

test('a fallback shows the failed attempt and the one that worked', async () => {
  const { json: { provider: first } } = await trace(idOf(await chat(key, { messages: user('hi') })));
  assert.ok((await providers()).length > 1, 'needs two providers');
  const { json } = await trace(idOf(await chat(key, { messages: user('hi') }, { 'x-tomato-chaos': `fail-provider=${first}` })));
  assert.equal(json.fallback, true);
  assert.equal(json.attempts[0].provider, first);
  assert.equal(json.attempts[0].result, 'chaos');
  assert.notEqual(json.provider, first);
});

test('a caller that hangs up is recorded and still charged', async () => {
  const stop = new AbortController();
  const r = await fetch(`${BASE}/v1/chat/completions`, {
    method: 'POST', signal: stop.signal, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'auto', stream: true, messages: user('Write 600 words about tomatoes') }),
  });
  await r.body.getReader().read();
  stop.abort();
  const { json } = await trace(idOf(r));
  assert.equal(json.outcome, 'client_left');
  assert.ok(json.cost_inr > 0);
});

test('another team cannot read a trace, and a wrong ID looks the same', async () => {
  const id = idOf(await chat(key, { messages: user('hi') }));
  await trace(id);
  const other = await createTeam();
  const [theirs, missing] = [await http(`/api/traces/${id}`, { key: other }), await http('/api/traces/00000000-0000-4000-8000-000000000000', { key: other })];
  assert.equal(theirs.status, 404);
  assert.equal(theirs.text, missing.text);
  assert.equal((await http(`/api/traces/${id}`)).status, 401);
});

test('dashboards show metrics, and teams see only their own requests', async () => {
  const login = async (email, password) => {
    const r = await http('/api/auth/login', { method: 'POST', body: { email, password } });
    assert.equal(r.status, 200, r.text);
    const cookie = r.headers.get('set-cookie').split(';')[0];
    return (path) => http(path, { headers: { cookie } });
  };
  const teamPassword = process.env.TEAM_PASSWORD ?? 'Team@12345';
  const [admin, member] = await Promise.all([login(process.env.ADMIN_EMAIL ?? 'admin@tomato.test', process.env.ADMIN_PASSWORD ?? 'Admin@12345'), login('support@tomato.test', teamPassword)]);

  const limited = await createTeam({ rpm: 1 });
  const id = idOf(await chat(limited, { messages: user('hi') }));
  await trace(id, limited);
  assert.equal((await chat(limited, { messages: user('hi') })).status, 429);
  await sleep(1500);

  const { json } = await admin('/api/admin/activity?range=1h&tests=show');
  assert.ok(json.totals.requests >= 2 && json.totals.limited >= 1);
  assert.ok(json.totals.p50_ms <= json.totals.p95_ms);
  assert.ok(json.spend.length > 0 && json.totals.cost_inr > 0);
  assert.equal(json.timeline.reduce((sum, t) => sum + t.requests, 0), json.totals.requests);

  assert.equal((await admin(`/api/admin/traces/${id}`)).status, 200);
  assert.equal((await member(`/api/team/traces/${id}`)).status, 404);
  assert.ok(!(await member('/api/team/traces?range=1h&tests=show')).text.includes(id));
  for (const path of ['activity', 'traces', `traces/${id}`]) assert.equal((await member(`/api/admin/${path}`)).status, 403, path);
  assert.equal((await admin('/api/admin/activity?range=100y')).status, 400);
});
