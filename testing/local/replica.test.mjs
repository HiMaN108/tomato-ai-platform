import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { login, provision, until } from './session.mjs';

test('policy changes and revocations invalidate a second API replica immediately', async (t) => {
  const replica = spawn(process.execPath, [fileURLToPath(new URL('./replica.mjs', import.meta.url))], { stdio: 'ignore' });
  t.after(async () => {
    if (replica.exitCode === null && !replica.signalCode) {
      const exited = once(replica, 'exit');
      replica.kill('SIGTERM');
      await exited;
    }
  });
  const base = 'http://127.0.0.1:' + (process.env.QA_REPLICA_PORT ?? '8083');
  await until(async () => {
    const response = await fetch(base + '/api/health', { redirect: 'error' }).catch(() => null);
    return response && (await response.json()).simulated;
  });
  assert.equal(replica.exitCode, null);
  const admin = await login('admin@tomato.test', 'Admin@12345');
  const { member, patch, keyId, key } = await provision(admin);
  const ask = () => fetch(base + '/v1/chat/completions', {
    method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'auto', messages: [{ role: 'user', content: 'How does an election work?' }] }),
  });
  assert.equal((await ask()).status, 200);
  assert.equal((await patch({ blocked_topics: ['politics'] })).status, 204);
  assert.equal((await ask()).status, 400);
  assert.equal((await member('/team/keys/' + keyId, 'DELETE')).status, 204);
  assert.equal((await ask()).status, 401);
});
