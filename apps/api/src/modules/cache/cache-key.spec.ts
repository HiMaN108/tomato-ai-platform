import { cacheKey, criticalWords } from './cache-key.js';
import type { ChatRequest } from '../gateway/chat.types.js';

const request: ChatRequest = { model: 'auto', messages: [{ role: 'user', content: 'What is the capital of France?' }], temperature: 0 };
const key = (change: Partial<ChatRequest> = {}, epoch = '1') => cacheKey({ ...request, ...change }, 'cheapest', 'model1', epoch);

it('bypasses unsafe traffic and scopes parameters, system instructions and policy changes', () => {
  for (const change of [{ tools: [] }, { temperature: undefined }, { temperature: 0.2 }, { stream: true }, { cache: false },
    { messages: [...request.messages, ...request.messages] }, { messages: [{ role: 'user', content: 'What is my balance?' }] },
  ]) expect(key(change)).toBeNull();
  for (const newKey of [key({ max_tokens: 10 }), key({}, '2'), key({ messages: [{ role: 'system', content: 'use French' }, ...request.messages] })]) {
    expect(newKey?.scope).not.toEqual(key()?.scope);
  }
});

it('preserves meaning-changing distinctions even for a very close embedding', () => {
  for (const [a,b] of [
    ['Is it safe?', 'Is it unsafe?'], ['7 days', '70 days'], ['USD 9', 'INR 9'], ['allowed', 'not allowed'],
    ['Which city is the capital of Austria?', 'Which city is the capital of Australia?'],
    ['fly from Goa to Agra', 'fly from Agra to Goa'], ['-4', '4'], ['12/02', '02/12'],
    ['TMT-123', 'TMT-124'], ['today', 'yesterday'], ['कल', 'आज'],
  ]) expect(criticalWords(a)).not.toBe(criticalWords(b));
});

it('allows close wording changes to be assessed by MiniLM', () => {
  expect(criticalWords("What's the capital city of France?")).toBe(criticalWords("What is the capital of France?"));
  expect(criticalWords('How do I reset a device?')).toBe(criticalWords('How can I reset a device?'));
});
