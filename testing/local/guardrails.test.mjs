import './offline.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chat, createTeam, user, parseSSE, http, sleep } from '../lib/client.mjs';

const response_format = { type: 'json_schema', json_schema: { name: 'confirmed', schema: {
  type: 'object', properties: { ok: { const: true } }, required: ['ok'], additionalProperties: false,
} } };
const key = await createTeam();

test('one repair, tracked in the same trace and billed', async () => {
  const r = await chat(key, { response_format, messages: user('fail once') });
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(r.json.choices[0].message.content), { ok: true });
  await sleep(800);
  const { json } = await http('/api/traces/' + r.headers.get('x-tomato-request-id'), { key });
  assert.deepEqual(json.attempts.map(a => a.phase), ['answer', 'repair']);
  assert.equal(json.total_tokens, r.json.usage.total_tokens);
  assert.equal(json.total_tokens, json.attempts.reduce((sum, a) => sum + a.tokens, 0));
  assert.ok(json.cost_inr > 0);
});

test('stream only contains validated data, no intermediate model text', async () => {
  const r = await chat(key, { stream: true, response_format, messages: user('fail once') });
  assert.equal(r.status, 200);
  assert.equal(parseSSE(r.text).done, true);
  assert.doesNotMatch(r.text, /not JSON/);
  assert.equal(parseSSE(r.text).chunks[0].choices[0].delta.content, '{"ok":true}');
});

test('a second invalid response fails without returning it', async () => {
  const r = await chat(key, { response_format, messages: user('always malformed') });
  assert.equal(r.status, 502);
  assert.equal(r.json.error.code, 'invalid_model_output');
  await sleep(700);
  const { json } = await http('/api/traces/' + r.headers.get('x-tomato-request-id'), { key });
  assert.equal(json.attempts.length, 2);
  assert.ok(json.cost_inr > 0);
});

test('a semantic block and an undecidable classifier both fail closed', async () => {
  const restricted = await createTeam({ blocked_topics: ['politics'] });
  for (const [text, code] of [['Who leads parliament?', 'content_policy_violation'], ['simulate undecidable', 'policy_unavailable']]) {
    const r = await chat(restricted, { messages: user(text) });
    assert.equal(r.json?.error.code, code, r.text);
  }
});
