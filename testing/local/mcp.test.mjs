import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { BASE, chat, createTeam, http, sleep, user } from '../lib/client.mjs';

const admin = 'offline-qa-analytics-read-only-fixture';
async function connect(t, token) {
  const client = new Client({ name: 'tomato-qa', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL('/api/mcp', BASE), {
    requestInit: { headers: { authorization: 'Bearer ' + token } },
  });
  t.after(() => client.close());
  await client.connect(transport);
  return client;
}
async function call(client, name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  assert.ok(!result.isError, result.content[0].text);
  return JSON.parse(result.content[0].text);
}

test('the stateless MCP endpoint authenticates every call and refuses untrusted origins', async () => {
  const body = { jsonrpc: '2.0', id: 42, method: 'tools/list' };
  const post = (key, headers) => http('/api/mcp', { method: 'POST', key, body, headers });
  assert.equal((await post()).status, 401);
  assert.equal((await post('wrong-token')).status, 401);
  assert.equal((await post(admin, { origin: 'https://foreign.invalid' })).status, 403);
  assert.equal((await http('/api/mcp')).status, 405);
});

test('official MCP client reads spend and health without any write tools', async (t) => {
  const client = await connect(t, admin);
  const tools = (await client.listTools()).tools;
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ['gateway_health', 'team_spend']);
  assert.ok(tools.every((tool) => tool.annotations.readOnlyHint));
  const yesterday = await call(client, 'team_spend', { limit: 1 });
  assert.equal(yesterday.timezone, 'Asia/Kolkata');
  assert.equal(yesterday.date, new Date(Date.now() - 18.5 * 3_600_000).toISOString().slice(0,10));
  assert.ok(yesterday.teams.length <= 1);
  const { totals } = await call(client, 'gateway_health', { range: '1h' });
  assert.equal(typeof totals.requests, 'number');
  assert.equal((await client.callTool({ name: 'team_spend', arguments: { limit: 51 } })).isError, true);
});

test('team-scoped results remain separate even with two connected clients', async (t) => {
  const keys = await Promise.all([createTeam(), createTeam()]);
  const [a, b] = await Promise.all(keys.map((key) => connect(t, key)));
  assert.equal((await chat(keys[0], { messages: user('Hello') })).status, 200);
  await sleep(650);
  const [mine, other] = await Promise.all([a, b].map((client) => call(client, 'team_spend', { day: 'today' })));
  assert.equal(mine.teams.length, 1);
  assert.equal(mine.teams[0].requests, 1);
  assert.ok(mine.teams[0].cost_inr > 0);
  assert.equal(other.teams.length, 0);
  assert.equal((await b.callTool({ name: 'team_spend', arguments: { team_id: mine.teams[0].team_id } })).isError, true);
  assert.equal((await call(b, 'gateway_health')).totals.requests, 0);
});
