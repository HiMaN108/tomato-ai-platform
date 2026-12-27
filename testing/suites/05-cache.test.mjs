// M4: useful hits, and no wrong answers.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { chat, content, createTeam, parseSSE, user, sleep } from '../lib/client.mjs';

let key;
before(async () => { key = await createTeam(); });
const ask = async (k, q) => {
  const r = await chat(k, { temperature: 0, messages: user(q) });
  assert.equal(r.status, 200, r.text);
  await sleep(700); // cache writes happen after the response
  return r.headers.get('x-tomato-cache');
};

test('a repeated question hits, and a paraphrase hits', async () => {
  assert.notEqual(await ask(key, 'What is the capital of France?'), 'hit');
  assert.equal(await ask(key, 'What is the capital of France?'), 'hit');
  assert.equal(await ask(key, "What's the capital city of France?"), 'hit');
});

const paraphrases = [
  ['How do I reset my password?', 'What are the steps to reset my password?'],
  ['What is your refund policy?', 'Tell me about your refund policy'],
  ['Which planet is the largest?', 'What is the largest planet?'],
];
for (const [first, second] of paraphrases) {
  test(`"${second}" reuses the answer to "${first}"`, async () => {
    await ask(key, first);
    assert.equal(await ask(key, second), 'hit');
  });
}

test('ordinary requests are cached too: no temperature, and streamed', async () => {
  const q = 'What is the chemical symbol for gold?';
  const streamed = await chat(key, { stream: true, messages: user(q) });
  const text = parseSSE(streamed.text).chunks.map((c) => c.choices[0]?.delta.content ?? '').join('');
  assert.notEqual(streamed.headers.get('x-tomato-cache'), 'hit');
  await sleep(700);
  const whole = await chat(key, { messages: user(q) });
  assert.equal(whole.headers.get('x-tomato-cache'), 'hit');
  assert.equal(content(whole), text);
  const again = await chat(key, { stream: true, messages: user(q) });
  assert.equal(again.headers.get('x-tomato-cache'), 'hit');
  assert.equal(parseSSE(again.text).done, true);
  assert.equal(parseSSE(again.text).chunks.map((c) => c.choices[0]?.delta.content ?? '').join(''), text);
});

test('a caller can refuse a cached answer', async () => {
  const q = 'What is the chemical symbol for silver?';
  await ask(key, q);
  assert.equal((await chat(key, { cache: false, messages: user(q) })).headers.get('x-tomato-cache'), 'bypass');
  assert.equal((await chat(key, { temperature: 0.9, messages: user(q) })).headers.get('x-tomato-cache'), 'bypass');
});

const traps = [
  ['a reversed direction', 'How do I convert miles to kilometres?', 'How do I convert kilometres to miles?'],
  ['an opposite', 'How do I open an account?', 'How do I close an account?'],
  ['a different number', 'Is a refund allowed after 7 days?', 'Is a refund allowed after 70 days?'],
  ['a negation', 'Which foods are safe for dogs?', 'Which foods are not safe for dogs?'],
  ['a different entity', 'What is the capital of Austria?', 'What is the capital of Australia?'],
  ['different customers', 'Write a greeting for 9876543210', 'Write a greeting for 9123456780'],
];
for (const [name, first, second] of traps) {
  test(`${name} is not served from cache`, async () => {
    await ask(key, first);
    assert.notEqual(await ask(key, second), 'hit');
  });
}

test('another team never gets this team\'s answer', async () => {
  const q = 'What is the boiling point of water at sea level?';
  await ask(key, q);
  assert.equal(await ask(key, q), 'hit');
  assert.notEqual(await ask(await createTeam(), q), 'hit');
});
