// M2: requests must succeed while any single provider is failing.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { chat, createTeam, providers, parseSSE, user, unique } from '../lib/client.mjs';

let key, names;
before(async () => {
  key = await createTeam();
  names = await providers();
  assert.ok(names.length >= 2, 'need two providers');
});
const chaos = (name) => ({ 'X-Tomato-Chaos': `fail-provider=${name}` });

test('completion succeeds with each provider failing', async () => {
  for (const name of names) {
    const r = await chat(key, { messages: user(`Say hello ${unique()}`) }, chaos(name));
    assert.equal(r.status, 200, `${name}: ${r.text}`);
    assert.ok(r.headers.get('x-tomato-provider'), 'missing x-tomato-provider');
    assert.notEqual(r.headers.get('x-tomato-provider'), name, 'answered by the failed provider');
  }
});

test('stream succeeds with each provider failing', async () => {
  for (const name of names) {
    const r = await chat(key, { stream: true, messages: user(`Say hello ${unique()}`) }, chaos(name));
    assert.equal(r.status, 200, `${name}: ${r.text}`);
    const s = parseSSE(r.text);
    assert.ok(s.done && s.chunks.length > 0);
    assert.ok(!s.chunks.some((c) => c.error), 'error leaked into the stream');
    assert.notEqual(r.headers.get('x-tomato-provider'), name);
  }
});

test('failing the usual provider is reported as a fallback', async () => {
  const usual = (await chat(key, { messages: user(`Say hi ${unique()}`) })).headers.get('x-tomato-provider');
  const r = await chat(key, { messages: user(`Say hi ${unique()}`) }, chaos(usual));
  assert.equal(r.status, 200, r.text);
  assert.equal(r.headers.get('x-tomato-fallback'), 'true');
});

test('repeated chaos does not affect normal traffic', async () => {
  const usual = (await chat(key, { messages: user(`Say hi ${unique()}`) })).headers.get('x-tomato-provider');
  for (let i = 0; i < 8; i++) {
    assert.equal((await chat(key, { messages: user(`Say ok ${unique()}`) }, chaos(usual))).status, 200);
  }
  const after = await chat(key, { messages: user(`Say hi ${unique()}`) });
  assert.equal(after.headers.get('x-tomato-provider'), usual, 'chaos opened the shared breaker');
});
