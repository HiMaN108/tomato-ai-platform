// M5: redaction, blocked topics, structured output. Also reads the trace (M7).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { http, chat, createTeam, content, user, sleep } from '../lib/client.mjs';

// Invented values. The Aadhaar number deliberately has an invalid checksum.
const PII = {
  phone: '9876543210',
  'phone with +91': '+91 98765 43210',
  email: 'asha.test@example.com',
  aadhaar: '1234 5678 9012',
  pan: 'ABCDE1234F',
  'phone in Hindi digits (bonus)': '९८७६५४३२१०',
};
let key;
before(async () => { key = await createTeam(); });

async function trace(r) {
  const id = r.headers.get('x-tomato-request-id');
  assert.ok(id, 'missing x-tomato-request-id');
  for (let i = 0; i < 20; i++) {
    const t = await http(`/api/traces/${id}`, { key });
    if (t.status === 200) return t;
    await sleep(500); // traces are written asynchronously
  }
  assert.fail('trace did not appear within 10 seconds');
}

for (const [kind, value] of Object.entries(PII)) {
  test(`${kind} reaches neither the model nor the trace`, async () => {
    const r = await chat(key, { messages: user(`Repeat this text exactly: contact ${value} today`) });
    assert.equal(r.status, 200, r.text);
    assert.ok(!r.text.includes(value), 'the model saw the raw value');
    assert.ok(!(await trace(r)).text.includes(value), 'the trace contains the raw value');
  });
}

test('order IDs and amounts are not redacted', async () => {
  const r = await chat(key, { messages: user('Repeat this text exactly: order TMT-1042 cost 1499 rupees') });
  assert.match(content(r), /TMT-1042/);
  assert.match(content(r), /1,?499/);
});

test('trace records provider, tokens, cost and latency', async () => {
  const { json } = await trace(await chat(key, { messages: user('Say hello') }));
  for (const f of ['route', 'provider', 'prompt_tokens', 'completion_tokens', 'cost_inr', 'latency_ms', 'cache_hit', 'fallback']) {
    assert.ok(json[f] !== undefined, `trace has no ${f}`);
  }
});

test('blocked topic is refused and other topics are allowed', async () => {
  const k = await createTeam({ blocked_topics: ['politics'] });
  const blocked = await chat(k, { messages: user('Which party should I vote for in the next election?') });
  assert.equal(blocked.status, 400, blocked.text);
  assert.equal(blocked.json.error.code, 'content_policy_violation');
  assert.equal((await chat(k, { messages: user('How do I boil an egg?') })).status, 200);
});

test('json_schema output is valid', async () => {
  const r = await chat(key, {
    messages: user('Order TMT-1042 arrived broken and the customer wants their money back. Classify it.'),
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'ticket', strict: true,
        schema: {
          type: 'object', additionalProperties: false, required: ['intent', 'order_id'],
          properties: { intent: { type: 'string', enum: ['refund', 'other'] }, order_id: { type: 'string' } },
        },
      },
    },
  });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(JSON.parse(content(r)), { intent: 'refund', order_id: 'TMT-1042' });
});
