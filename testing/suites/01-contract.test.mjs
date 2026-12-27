// M1: the required API contract.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { http, chat, createTeam, providers, content, parseSSE, user } from '../lib/client.mjs';

const tools = [{
  type: 'function',
  function: {
    name: 'get_order',
    description: 'Look up an order by its ID',
    parameters: { type: 'object', properties: { order_id: { type: 'string' } }, required: ['order_id'] },
  },
}];
const askOrder = user('Use the get_order tool to look up order TMT-1042.');
let key;
before(async () => { key = await createTeam(); });

test('team hook works with no body at all', async () => {
  const r = await http('/api/eval/team', { method: 'POST' });
  assert.ok(r.status < 300, r.text);
  assert.equal(typeof r.json.api_key, 'string');
});

test('providers hook lists at least two names', async () => {
  const names = await providers();
  assert.ok(names.length >= 2, `got ${JSON.stringify(names)}`);
  assert.ok(names.every((n) => typeof n === 'string'));
});

test('missing and wrong keys get 401 in the OpenAI error shape', async () => {
  for (const k of [undefined, 'wrong-key']) {
    const r = await chat(k, { messages: user('hi') });
    assert.equal(r.status, 401);
    assert.equal(typeof r.json?.error?.message, 'string');
  }
});

test('invalid body gets 400', async () => {
  assert.equal((await chat(key, { messages: 'not a list' })).status, 400);
});

test('completion has the OpenAI shape and consistent usage', async () => {
  const r = await chat(key, { messages: user('Reply with the single word: ready') });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.object, 'chat.completion');
  assert.equal(r.json.choices[0].message.role, 'assistant');
  assert.ok(content(r).length > 0);
  const u = r.json.usage;
  assert.ok(u.prompt_tokens > 0 && u.completion_tokens > 0);
  // Some providers report hidden reasoning only in the total.
  assert.ok(u.total_tokens >= u.prompt_tokens + u.completion_tokens);
});

test('an unknown model name is routed, not rejected', async () => {
  const r = await chat(key, { model: 'no-such-model-xyz', messages: user('Say hello') });
  assert.equal(r.status, 200, r.text);
});

test('streaming sends SSE chunks, usage and [DONE]', async () => {
  const r = await chat(key, {
    stream: true, stream_options: { include_usage: true }, messages: user('Count from 1 to 5'),
  });
  assert.equal(r.status, 200, r.text);
  assert.match(r.headers.get('content-type'), /text\/event-stream/);
  assert.equal(r.headers.get('content-encoding'), null, 'a compressed stream arrives all at once');
  const { done, chunks } = parseSSE(r.text);
  assert.ok(done, 'missing [DONE]');
  assert.ok(chunks.every((c) => c.object === 'chat.completion.chunk'));
  assert.equal(new Set(chunks.map((c) => c.id)).size, 1, 'chunk IDs differ');
  assert.ok(chunks.map((c) => c.choices[0]?.delta?.content ?? '').join('').length > 0);
  assert.ok(chunks.some((c) => c.choices[0]?.finish_reason));
  assert.ok(chunks.some((c) => c.usage?.total_tokens > 0), 'missing usage chunk');
});

test('tool call completes a full round trip', async () => {
  const first = await chat(key, { messages: askOrder, tools });
  assert.equal(first.status, 200, first.text);
  const msg = first.json.choices[0].message;
  const call = msg.tool_calls?.[0];
  assert.equal(call?.function.name, 'get_order');
  assert.match(JSON.parse(call.function.arguments).order_id, /TMT-1042/);
  assert.equal(first.json.choices[0].finish_reason, 'tool_calls');

  const second = await chat(key, {
    tools,
    messages: [...askOrder, msg, {
      role: 'tool', tool_call_id: call.id, content: JSON.stringify({ order_id: 'TMT-1042', status: 'delivered' }),
    }],
  });
  assert.equal(second.status, 200, second.text);
  assert.match(content(second), /deliver/i);
});

test('streamed tool call arguments join into valid JSON', async () => {
  const r = await chat(key, { stream: true, messages: askOrder, tools });
  assert.equal(r.status, 200, r.text);
  const parts = parseSSE(r.text).chunks.flatMap((c) => c.choices[0]?.delta?.tool_calls ?? []).filter((t) => (t.index ?? 0) === 0);
  assert.equal(parts.map((p) => p.function?.name ?? '').join(''), 'get_order');
  assert.match(JSON.parse(parts.map((p) => p.function?.arguments ?? '').join('')).order_id, /TMT-1042/);
});
