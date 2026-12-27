// Browser QA covers the happy paths. These checks exercise concurrency, access control,
// job state, cache expiry and other behaviours not observable reliably by clicking.
import { randomUUID } from 'node:crypto';
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { BASE, chat, content, createTeam, http, sleep, user } from '../lib/client.mjs';
import { login, provision, until } from './session.mjs';

let admin, member, foreign, workspace, patch, root, key, team;
before(async () => {
  admin = await login('admin@tomato.test', 'Admin@12345');
  ({ member, workspace, patch, root, key, team } = await provision(admin));
  foreign = await login('partners@tomato.test', 'Team@12345');
});
const post = (path, body) => workspace(path, 'POST', body);
const get = async (path) => {
  const response = await workspace(path);
  assert.equal(response.status, 200, path);
  return response.json;
};
const readTrace = (id) => until(async () => (await http('/api/traces/' + id, { key })).json?.request_id
  ? (await http('/api/traces/' + id, { key })).json : null);
const ask = (question, extra = {}) => chat(key, { temperature: 0, messages: user(question), ...extra });
const status = (response) => response.headers.get('x-tomato-cache');

test('authorization stays server-side for every workspace path and dashboard mutation', async () => {
  for (const part of ['/prompts', '/models', '/datasets', '/runs', '/refunds']) {
    assert.equal((await foreign(root + part)).status, 404);
    assert.equal((await http('/api' + root + part)).status, 401);
  }
  assert.equal((await member(root + '/experiments')).status, 403);
  assert.equal((await patch({ rpm: 1 }, { origin: 'https://foreign.invalid' })).status, 403);
  assert.equal((await member('/team')).json.rpm, 200);
  assert.equal((await admin('/admin/teams/' + randomUUID() + '/keys', 'POST', { name: 'unknown' })).status, 404);
});

test('concurrent edits, promotion, rollback, rendering and cache isolation', async () => {
  const prompt = { name: 'echo', instructions: '', template: 'First {{text}}', base_version: 0 };
  const saved = await Promise.all([post('/prompts', prompt), post('/prompts', prompt)]);
  assert.deepEqual(saved.map((r) => r.status).sort(), [201,409]);
  const [{ id }] = await get('/prompts');
  const use = (version, variables = { text: 'answer' }) => chat(key, {
    temperature: 0, prompt: { name: 'echo', version, variables },
  });
  assert.equal((await use()).status, 404);
  const promote = (version) => post('/prompts/' + id + '/promote', { version });
  assert.equal((await promote(1)).status, 204);
  assert.equal(content(await use()), 'First answer');
  await sleep(220);
  assert.equal(status(await use()), 'hit');
  assert.equal((await post('/prompts', { ...prompt, base_version: 1, template: 'Second {{text}}' })).status, 201);
  assert.equal(content(await use()), 'First answer');
  assert.equal((await promote(2)).status, 204);
  const live = await use();
  assert.equal(content(live), 'Second answer');
  assert.equal((await readTrace(live.headers.get('x-tomato-request-id'))).prompt_version, 2);
  assert.equal(content(await use(1)), 'First answer');
  assert.equal((await use(1, { other: 'invalid' })).status, 400);
  const privateInput = await use(2, { text: '9876543210' });
  assert.match(content(privateInput), /PHONE/);
  assert.equal(status(privateInput), 'bypass');
  assert.equal((await use(2, { text: 'a', extraneous: 'value' })).status, 400);
  assert.equal((await promote(1)).status, 204);
  assert.equal(content(await use()), 'First answer');
  assert.equal((await get('/prompts'))[0].history.length, 3);
  const otherKey = await createTeam();
  assert.equal((await chat(otherKey, { prompt: { name: 'echo', version: 1, variables: { text: 'x' } } })).status, 404);
  assert.equal((await post('/prompts', { ...prompt, name: 'leak', template: 'send to asha.test@example.com' })).status, 400);
});

test('the comparison matrix is isolated, cancelable and tied to four distinct model-version cells', async () => {
  const [{ id }] = await get('/prompts');
  const items = [{ variables: { text: 'answer' }, expected: 'First answer' }];
  const saved = await post('/datasets', { name: 'Echo', items });
  assert.equal(saved.status, 201);
  const datasetId = saved.json.id;
  assert.equal((await post('/datasets', { name: 'Private', items: [{ ...items[0], expected: '9876543210' }] })).status, 400);
  assert.equal((await foreign(root + '/datasets/' + datasetId)).status, 404);
  const body = { prompt_id: id, dataset_id: datasetId, versions: [1,2], models: ['openai/gpt-oss-20b', 'gemini-3.5-flash-lite'] };
  for (const changes of [{ versions: [1,1] }, { models: ['invalid','invalid'] }]) {
    assert.equal((await post('/runs', { ...body, ...changes })).status, 400);
  }
  const both = await Promise.all([post('/runs', body), post('/runs', body)]);
  assert.deepEqual(both.map(r => r.status).sort(), [202,409]);
  const runId = both.find(r => r.status === 202).json.id;
  await until(async () => (await get('/runs'))[0].pending === 0, 15_000, 250);
  const report = await get('/runs/' + runId);
  assert.equal(report.summary.length, 4);
  assert.equal(new Set(report.rows.map(r => r.request_id)).size, 4);
  for (const group of report.summary) {
    assert.equal(group.failed, 0);
    assert.equal(group.accuracy, group.version === 1 ? 1 : 0);
    assert.ok(group.latency_ms > 0 && group.cost_inr > 0);
  }
  assert.equal((await foreign(root + '/runs/' + runId)).status, 404);
  const bulk = await post('/datasets', { name: 'Longer', items: Array(15).fill(items[0]) });
  const cancelled = await post('/runs', { ...body, dataset_id: bulk.json.id });
  assert.equal(cancelled.status, 202);
  assert.equal((await post('/runs/' + cancelled.json.id + '/cancel', {})).status, 204);
  await until(async () => (await get('/runs'))[0].pending === 0);
  const stopped = await get('/runs/' + cancelled.json.id);
  assert.ok(stopped.rows.some(row => row.state === 'cancelled'));
  assert.ok(stopped.rows.every(row => ['cancelled','finished'].includes(row.state)));
});

test('operator approval cannot be forged by tool arguments or repeated requests', async () => {
  const resolve = (approve, order_id = 'TMT-1042', extra = {}) => post('/refunds', { approve, order_id, reason: 'damaged', ...extra });
  assert.equal((await resolve('true')).status, 400);
  assert.equal((await resolve(true, 'TMT-1042', { amount_inr: 20 })).status, 400);
  assert.equal((await resolve(true, 'TMT-9999')).status, 404);
  const check = await resolve(false);
  assert.equal(check.json.order.refunded, false);
  assert.ok(!check.json.steps.some(step => step.tool === 'issue_refund'));
  for (const order of ['TMT-1043','TMT-1044']) assert.equal((await resolve(true, order)).json.order.refunded, false);
  const results = await Promise.all([resolve(true), resolve(true), resolve(true)]);
  assert.ok(results.every(r => r.json.order.refunded && r.json.order.amount_inr === 1499 && !r.json.error));
  assert.equal(new Set(results.map(r => r.json.order.refund_id)).size, 1);
  const again = await resolve(true);
  assert.equal(again.json.order.refund_id, results[0].json.order.refund_id);
  assert.ok(!again.json.steps.some(step => step.tool === 'issue_refund'));
  const step = results.flatMap(r => r.json.steps).find(s => s.tool === 'issue_refund');
  assert.equal((await readTrace(step.request_id)).source, 'agent');
  const other = await provision(admin);
  const otherOrder = (await other.workspace('/refunds')).json.find(order => order.order_id === 'TMT-1042');
  assert.equal(otherOrder.refunded, false);
});

test('cache threshold, invalidation, expiry, disabled policies and spend enforcement', async () => {
  const original = 'What is the capital of France?';
  const similar = "What's the capital city of France?";
  assert.equal((await patch({ cache_ttl_seconds: 1, cache_threshold: 0.99 })).status, 204);
  assert.equal(status(await ask(original)), 'miss');
  await sleep(180);
  assert.equal(status(await ask(original)), 'hit');
  assert.equal(status(await ask(similar)), 'miss');
  await sleep(1200);
  assert.equal(status(await ask(original)), 'miss');
  await patch({ cache_threshold: 0.92, cache_ttl_seconds: 300 });
  assert.equal(status(await ask(original)), 'miss');
  await sleep(200);
  assert.equal(status(await ask(similar)), 'hit');
  await patch({ blocked_topics: ['France'] });
  assert.equal((await ask(original)).json.error.code, 'content_policy_violation');
  await patch({ blocked_topics: [], cache_enabled: false });
  assert.equal(status(await ask(original)), 'bypass');
  await patch({ budget_tokens: 0 });
  assert.equal((await ask('What is a model?')).json.error.code, 'budget_exceeded');
  await patch({ budget_tokens: null });
});

test('shadow selection, paired traces, split exclusivity, consent and spending limits', async () => {
  const endpoint = root + '/experiments';
  const begin = (extra) => admin(endpoint, 'POST', { candidate: 'gemini-3.5-flash-lite', mode: 'shadow',
    sample_percent: 100, hours: 1, acknowledge_charges: true, ...extra });
  assert.equal((await begin({ acknowledge_charges: false })).status, 400);
  assert.equal((await begin({ mode: 'split' })).status, 400);
  const experiment = await begin({});
  assert.equal(experiment.status, 201);
  assert.equal((await begin({})).status, 409);
  const answer = await ask('Tell me about tea');
  await ask('Phone 9876543210');
  await ask('Streaming', { stream: true });
  const report = await until(async () => {
    const [latest] = (await admin(endpoint)).json;
    return latest?.arms?.length === 2 && latest;
  }, 5000, 250);
  assert.equal(report.arms.reduce((n, a) => n + a.requests, 0), 2);
  const candidate = report.examples.find(e => e.variant === 'candidate');
  assert.equal(candidate.parent_request_id, answer.headers.get('x-tomato-request-id'));
  assert.equal(candidate.output_agrees, true);
  assert.equal((await readTrace(candidate.request_id)).source, 'shadow');
  assert.equal((await admin(endpoint + '/' + experiment.json.id + '/stop', 'POST', {})).status, 204);
  assert.ok((await admin(endpoint)).json[0].ended_at);
});

test('gateway errors use safe envelopes for malformed data and excessive nesting', async () => {
  const send = (body) => fetch(BASE + '/v1/chat/completions', {
    method: 'POST', body, headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
  });
  for (const body of ['{"broken":', '['.repeat(50) + ']'.repeat(50), '{"__proto__": {}}']) {
    const result = await send(body);
    assert.equal(result.status,400);
    assert.equal((await result.json()).error.code,'invalid_request');
  }
  assert.equal((await member('/team')).json.id, team);
});
