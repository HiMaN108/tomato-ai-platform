import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chat, content, createTeam, parseSSE, sleep, unique, user } from '../lib/client.mjs';
import './offline.mjs';

const ask = async (key, body) => {
  const response = await chat(key, body);
  assert.equal(response.status, 200, response.text);
  await sleep(500); // cache writes happen after the response
  return response;
};
const header = (response, name) => response.headers.get('x-tomato-' + name);
const settle = () => sleep(2300); // the simulated rate limit lasts two seconds

test('an answer from a fallback is reused when the team left the choice of model to us', async () => {
  const key = await createTeam();
  const body = { model: 'auto', messages: user('busy once ' + unique()) };
  const first = await ask(key, body);
  assert.equal(header(first, 'fallback'), 'true');
  const second = await ask(key, body);
  assert.equal(header(second, 'cache'), 'hit');
  assert.equal(content(second), content(first));
  const trace = await fetch(`${process.env.BASE_URL}/api/traces/${header(second, 'request-id')}`, { headers: { authorization: `Bearer ${key}` } });
  assert.equal((await trace.json()).model, first.json.model, 'the hit names the model that wrote the answer');
  await settle();
});

for (const model of ['openai/gpt-oss-20b', 'best_quality']) {
  test(`a fallback answer is not reused for ${model}`, async () => {
    const key = await createTeam();
    const body = { model, messages: user('busy once ' + unique()) };
    assert.equal(header(await ask(key, body), 'fallback'), 'true');
    assert.equal(header(await ask(key, body), 'cache'), 'miss');
    await settle();
  });
}

test('an answer cut at max_tokens is reused only for the same limit, and still says it was cut', async () => {
  const key = await createTeam();
  const body = (max_tokens) => ({ model: 'auto', max_tokens, messages: user('cut short, please') });
  const first = await ask(key, body(5));
  assert.equal(first.json.choices[0].finish_reason, 'length');
  const second = await ask(key, body(5));
  assert.equal(header(second, 'cache'), 'hit');
  assert.equal(second.json.choices[0].finish_reason, 'length');
  const streamed = await ask(key, { ...body(5), stream: true });
  assert.equal(header(streamed, 'cache'), 'hit');
  assert.ok(parseSSE(streamed.text).chunks.some((chunk) => chunk.choices[0]?.finish_reason === 'length'));
  assert.equal(header(await ask(key, body(50)), 'cache'), 'miss');
});
