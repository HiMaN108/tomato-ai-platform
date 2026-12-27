import './offline.mjs';
import assert from 'node:assert/strict';
import { http, sleep, unique } from '../lib/client.mjs';

export async function login(email, password) {
  const response = await http('/api/auth/login', { method: 'POST', body: { email, password } });
  assert.equal(response.status, 200, 'QA login failed');
  const cookie = response.headers.get('set-cookie').split(';')[0];
  return (path, method = 'GET', body, headers = {}) => http('/api' + path, { method, body, headers: { cookie, ...headers } });
}

export async function provision(admin, rpm = 200) {
  const email = `qa-${unique()}@tomato.test`;
  const password = 'workspace-test-password';
  const created = await admin('/admin/teams', 'POST', { name: 'QA ' + unique(), email, password, rpm, budget_inr: 10 });
  assert.equal(created.status, 201, 'Team provision failed');
  const member = await login(email, password);
  const team = created.json.id;
  const key = await member('/team/keys', 'POST', { name: 'qa' });
  assert.equal(key.status, 201, 'Key provision failed');
  const root = '/workspace/' + team;
  return {
    team, member, root, keyId: key.json.id, key: key.json.api_key,
    workspace: (path, method, body) => member(root + path, method, body),
    patch: (data, headers) => admin('/admin/teams/' + team, 'PATCH', data, headers),
  };
}

export async function until(check, timeout = 8000, delay = 120) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await sleep(delay);
  }
  assert.fail('Expected state did not appear within ' + timeout + ' ms');
}
