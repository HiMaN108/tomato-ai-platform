import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unique } from '../lib/client.mjs';
import { login, provision, until } from './session.mjs';

test('a comparison waits for a busy provider instead of marking its answers wrong', { timeout: 60_000 }, async () => {
  const admin = await login('admin@tomato.test', 'Admin@12345');
  const { workspace } = await provision(admin);
  const post = (path, data) => workspace(path, 'POST', data);
  const prompt = { name: 'busy', instructions: '', template: '{{text}}' };
  const first = await post('/prompts', { ...prompt, base_version: 0 });
  await post('/prompts', { ...prompt, base_version: 1 });
  const text = 'busy once ' + unique();
  const dataset = await post('/datasets', { name: 'busy', items: [{ variables: { text }, expected: text }] });
  const run = await post('/runs', { prompt_id: first.json.prompt_id, dataset_id: dataset.json.id,
    versions: [1, 2], models: ['openai/gpt-oss-20b', 'gemini-3.5-flash-lite'] });
  const get = async () => (await workspace('/runs')).json[0];
  await until(async () => (await get()).resume_at, 10_000, 100);
  const final = await until(async () => {
    const state = await get();
    return state.pending === 0 && state;
  }, 30_000, 500);
  assert.equal(final.failed, 0);
  const { rows } = (await workspace('/runs/' + run.json.id)).json;
  assert.ok(rows.length === 4 && rows.every((row) => row.correct && row.cost_inr > 0));
});
