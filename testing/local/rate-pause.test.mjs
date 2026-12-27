import { test } from 'node:test';
import assert from 'node:assert/strict';
import { login, provision, until } from './session.mjs';

test('a comparison pauses on real Redis RPM and finishes without duplicate billing after reset', { timeout: 100_000 }, async () => {
  const admin = await login('admin@tomato.test', 'Admin@12345');
  const { member, workspace } = await provision(admin, 3);
  const post = (path, data) => workspace(path, 'POST', data);
  const prompt = { name: 'slow', instructions: '', template: 'hello {{name}}' };
  const first = await post('/prompts', { ...prompt, base_version: 0 });
  await post('/prompts', { ...prompt, base_version: 1 });
  const dataset = await post('/datasets', { name: 'sample', items: [{ variables: { name: 'world' }, expected: 'hello world' }] });
  const run = await post('/runs', { prompt_id: first.json.prompt_id, dataset_id: dataset.json.id,
    versions: [1,2], models: ['openai/gpt-oss-20b', 'gemini-3.5-flash-lite'] });
  assert.equal(run.status, 202);
  const get = async () => (await workspace('/runs')).json[0];
  const waiting = await until(async () => {
    const state = await get();
    return state.resume_at && state;
  }, 10000, 400);
  assert.equal(waiting.pending, 1);
  assert.equal(waiting.failed, 0);
  const waitMs = Date.parse(waiting.resume_at) - Date.now();
  assert.ok(waitMs > 45_000 && waitMs < 65_000);
  const final = await until(async () => {
    const state = await get();
    return state.pending === 0 && state;
  }, 85_000, 5000);
  assert.equal(final.failed, 0);
  const report = (await workspace('/runs/' + run.json.id)).json;
  assert.equal(report.rows.length, 4);
  assert.ok(report.rows.every((row) => row.correct && row.cost_inr > 0));
  const totals = await until(async () => {
    const { totals } = (await member('/team/activity')).json;
    return totals.answered === 4 && totals;
  });
  assert.equal(totals?.answered, 4);
  assert.equal(totals?.limited, 1);
  assert.equal(Math.round(totals.cost_inr * 1e6), report.rows.reduce((n, row) => n + Math.round(row.cost_inr * 1e6), 0));
});
