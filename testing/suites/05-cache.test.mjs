// M4: useful hits, and no wrong answers.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { chat, createTeam, user, sleep } from '../lib/client.mjs';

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

const traps = [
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
