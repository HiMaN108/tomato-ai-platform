// Dashboard logins, roles and separation between teams. Needs the seeded demo logins.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { http, unique } from '../lib/client.mjs';

const ADMIN = [process.env.ADMIN_EMAIL ?? 'admin@tomato.test', process.env.ADMIN_PASSWORD ?? 'Admin@12345'];
const TEAM_PASSWORD = process.env.TEAM_PASSWORD ?? 'Team@12345';

const login = (email, password) => http('/api/auth/login', { method: 'POST', body: { email, password } });
async function session(email, password) {
  const r = await login(email, password);
  assert.equal(r.status, 200, r.text);
  const [cookie, ...flags] = r.headers.get('set-cookie').split('; ');
  assert.ok(flags.includes('HttpOnly') && flags.includes('SameSite=Lax'), 'cookie is not protected');
  return (path, options = {}) => http(path, { ...options, headers: { cookie } });
}

let admin, support, partners;
before(async () => {
  [admin, support, partners] = await Promise.all([
    session(...ADMIN), session('support@tomato.test', TEAM_PASSWORD), session('partners@tomato.test', TEAM_PASSWORD),
  ]);
});

test('wrong password and unknown email look the same', async () => {
  const [a, b] = [await login(ADMIN[0], 'wrong'), await login(`${unique()}@tomato.test`, 'wrong')];
  assert.equal(a.status, 401);
  assert.equal(a.text, b.text);
});

test('nothing is readable without signing in', async () => {
  for (const path of ['/api/auth/me', '/api/admin/teams', '/api/team', '/api/team/keys']) {
    assert.equal((await http(path)).status, 401, path);
  }
});

test('each role is kept out of the other dashboard', async () => {
  assert.equal((await support('/api/admin/teams')).status, 403);
  assert.equal((await admin('/api/team')).status, 403);
});

test('responses never contain password or key hashes', async () => {
  for (const r of [await admin('/api/auth/me'), await admin('/api/admin/teams'), await support('/api/team/keys')]) {
    assert.equal(r.status, 200);
    assert.doesNotMatch(r.text, /hash/);
  }
});

test('a key is shown once, and only its own team can see or revoke it', async () => {
  const name = `test-${unique()}`;
  const made = await support('/api/team/keys', { method: 'POST', body: { name } });
  assert.equal(made.status, 201, made.text);
  const { id, api_key } = made.json;

  assert.ok(!(await support('/api/team/keys')).text.includes(api_key), 'full key was returned again');
  assert.ok(!(await partners('/api/team/keys')).text.includes(id), 'visible to another team');
  assert.equal((await partners(`/api/team/keys/${id}`, { method: 'DELETE' })).status, 404);

  assert.equal((await support(`/api/team/keys/${id}`, { method: 'DELETE' })).status, 204);
  assert.ok((await support('/api/team/keys')).json.find((k) => k.id === id).revoked_at);
});

test('a request cannot choose its own team', async () => {
  const { id } = (await partners('/api/team')).json;
  const r = await support('/api/team/keys', { method: 'POST', body: { name: 'x', team_id: id } });
  assert.equal(r.status, 400);
});

test('admin creates a team whose login works, and duplicates are refused', async () => {
  const email = `team-${unique()}@tomato.test`;
  const body = { name: `Test ${unique()}`, rpm: 5, budget_inr: 12.5, email, password: 'a-long-password' };
  assert.equal((await admin('/api/admin/teams', { method: 'POST', body })).status, 201);
  const mine = await (await session(email, body.password))('/api/team');
  assert.deepEqual([mine.json.name, mine.json.rpm, mine.json.budget_inr, mine.json.budget_tokens], [body.name, 5, 12.5, null]);
  assert.equal((await admin('/api/admin/teams', { method: 'POST', body })).status, 409);
});

test('invalid limits are refused', async () => {
  const good = { name: 'Bad', rpm: 5, email: `${unique()}@tomato.test`, password: 'a-long-password' };
  for (const bad of [{ rpm: 0 }, { rpm: 1.5 }, { budget_inr: -1 }, { password: 'short' }, { email: 'nope' }]) {
    assert.equal((await admin('/api/admin/teams', { method: 'POST', body: { ...good, ...bad } })).status, 400, JSON.stringify(bad));
  }
});

test('signing out ends the session on the server', async () => {
  const s = await session('support@tomato.test', TEAM_PASSWORD);
  assert.equal((await s('/api/auth/logout', { method: 'POST' })).status, 204);
  assert.equal((await s('/api/auth/me')).status, 401, 'the old cookie still works');
});

test('repeated login attempts are slowed down', async () => {
  const email = `${unique()}@tomato.test`;
  const statuses = [];
  for (let i = 0; i < 11; i++) statuses.push((await login(email, 'wrong')).status);
  assert.deepEqual([statuses[0], statuses[10]], [401, 429]);
});

test('admin sets how a team picks its AI, and sees provider health', async () => {
  const { id } = (await support('/api/team')).json;
  const set = (routing_policy, as = admin) => as(`/api/admin/teams/${id}`, { method: 'PATCH', body: { routing_policy } });
  assert.equal((await set('fastest')).status, 204);
  assert.equal((await support('/api/team')).json.routing_policy, 'fastest');
  assert.equal((await set('cheapest')).status, 204);
  assert.equal((await set('magic')).status, 400);
  assert.equal((await set('fastest', support)).status, 403);

  const health = await admin('/api/admin/providers');
  assert.ok(health.json.every((m) => m.provider && m.model && m.state));
  assert.doesNotMatch(health.text, /apiKey|gsk_/);
  assert.equal((await support('/api/admin/providers')).status, 403);
});

test('admin changes limits, and they apply to the next request', async () => {
  const email = `team-${unique()}@tomato.test`;
  const body = { name: `Test ${unique()}`, rpm: 60, budget_inr: 5, email, password: 'a-long-password' };
  const { id } = (await admin('/api/admin/teams', { method: 'POST', body })).json;
  const mine = await session(email, body.password);
  const { api_key } = (await mine('/api/team/keys', { method: 'POST', body: { name: 'k' } })).json;
  const change = (limits) => admin(`/api/admin/teams/${id}`, { method: 'PATCH', body: limits });

  assert.equal((await change({ budget_inr: 0 })).status, 204);
  const refused = await http('/v1/chat/completions', { method: 'POST', key: api_key, body: { model: 'auto', messages: [{ role: 'user', content: 'hi' }] } });
  assert.equal(refused.status, 429, refused.text);
  assert.equal(refused.json.error.code, 'budget_exceeded');

  assert.equal((await change({ budget_inr: null })).status, 204);
  const team = (await mine('/api/team')).json;
  assert.deepEqual([team.budget_inr, team.rpm, team.spent_inr], [null, 60, 0]);
  for (const bad of [{}, { rpm: null }, { rpm: 0 }, { budget_inr: -1 }]) assert.equal((await change(bad)).status, 400, JSON.stringify(bad));
});
