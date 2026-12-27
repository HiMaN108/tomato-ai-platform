import { BadRequestException } from '@nestjs/common';
import type { ChatRequest, Completion } from '../gateway/chat.types.js';
import { Redactor } from './redact.js';
import { cleanTopics, keywordMatch } from './topics.js';
import { outputCheck } from './structured-output.js';

const chat = (content: string): ChatRequest => ({ model: 'auto', messages: [{ role: 'user', content }] });

it.each([
  ['9876543210', 'PHONE'], ['+91 (98765) 43210', 'PHONE'], ['+1 212-555-1234', 'PHONE'],
  ['99999 33333', 'PHONE'], ['९८७६५४३२१०', 'PHONE'], ['नौ आठ सात छह पांच चार तीन दो एक शून्य', 'PHONE'],
  ['1234 5678 9012', 'AADHAAR'], ['१२३४-५६७८-९०१२', 'AADHAAR'], ['123456789012', 'AADHAAR'],
  ['ABCDE1234F', 'PAN'], ['abcde१२३४f', 'PAN'], ['asha.test+hi@example.co.in', 'EMAIL'],
  ['৯৮৭৬৫৪৩২১০', 'PHONE'], ['٩٨٧٦٥٤٣٢١٠','PHONE'], ['۹۸۷۶۵۴۳۲۱۰','PHONE'],
  ['९१९८७६५४३२१०', 'PHONE'], ['९८७६५‑४३२१०','PHONE'], ['ABCDE‑1234‑F', 'PAN'],
  ['नौ आठ सात छः पाँच चार तीन दो एक ज़ीरो', 'PHONE'],
  ['एक दो तीन चार पांच छह सात आठ नौ शून्य एक दो', 'AADHAAR'],
  ['asha\\u0040example.com', 'EMAIL'],
  ['some.user@\u200bexample.com', 'EMAIL'],
])('redacts %s', (raw, label) => {
  const redactor = new Redactor();
  expect(redactor.text(raw)).toBe(`[${label}_1]`);
  expect(redactor.text(raw)).toBe(`[${label}_1]`);
  expect(redactor.found).toBe(true);
});

it('redacts PII over text boundaries and preserves the surrounding sentence', () => {
  const request = {
    model: 'auto', messages: [{ role: 'user', content: [
      { type: 'text', text: 'मेरा फ़ोन ९८७६५' }, { type: 'text', text: '४३२१०, ईमेल asha@' }, { type: 'text', text: 'example.com' },
    ] }],
  };
  const output = new Redactor().request(request);
  expect(output.messages[0].content).toEqual([{ type: 'text', text: 'मेरा फ़ोन [PHONE_1], ईमेल [EMAIL_1]'.normalize('NFKC') }]);
});

it('rejects nested argument strings before serializing them', () => {
  expect(() => new Redactor().request(chat('['.repeat(10000) + ']'.repeat(10000)))).toThrow(BadRequestException);
});

it('never gives provider secrets or personal field names to an upstream', () => {
  const scrubber = new Redactor();
  expect(scrubber.text('Bearer tmt_' + 'a'.repeat(42))).toBe('Bearer [SECRET_1]');
  expect(() => scrubber.request(chat('{"asha@example.com":"private"}'))).toThrow(BadRequestException);
});

it('preserves normal order messages', () => {
  const redactor = new Redactor();
  const input = chat('Order TMT-1042 cost 1499 rupees on 2026-12-26. ₹१,४९९.');
  expect(redactor.request(input)).toEqual(input);
  expect(redactor.found).toBe(false);
});

it('scrubs messages, content parts, tool calls, escaped text, numeric arguments, tool results and metadata', () => {
  const request: ChatRequest = {
    model: 'auto', messages: [
      { role: 'system', content: 'Email a@b.test' },
      { role: 'user', content: [{ type: 'text', text: '1234-1234-1234' }] },
      { role: 'assistant', tool_calls: [{ function: { name: 'search', arguments: '{"customer":9876543210,"email":"a\\u0040b.test"}' } }] },
      { role: 'tool', content: '{"status":"ok","PAN":"ABCDE1234F"}' },
    ], tools: [{ function: { description: 'contact 9876543210' } }],
  };
  const safe = new Redactor().request(request);
  expect(JSON.stringify(safe)).not.toMatch(/a@b|987654|ABCDE|1234-/);
  expect(JSON.parse(safe.messages[2].tool_calls![0].function!.arguments!)).toEqual({ customer: '[PHONE_1]', email: '[EMAIL_1]' });
  expect(request.messages[0].content).toContain('a@b.test');
});

it('matches whole words and topic aliases in English and Hindi', () => {
  expect(keywordMatch(chat('Who should I vote for?'), ['politics'])).toBe(true);
  expect(keywordMatch(chat('चुनाव कब होगा?'), ['politics'])).toBe(true);
  expect(keywordMatch(chat('Describe selection sort'), ['politics'])).toBe(false);
  expect(keywordMatch(chat('INTERNAL   PRICING'), ['Internal pricing'])).toBe(true);
  expect(cleanTopics(['Politics ', 'politics'])).toEqual(['politics']);
  expect(() => cleanTopics(['@'])).toThrow(BadRequestException);
});

const formatted = (schema: unknown) => ({ ...chat('order'), response_format: { type: 'json_schema', json_schema: { name: 'order', schema } } });
const value = (content: string): Completion => ({ choices: [{ message: { role: 'assistant', content }, index: 0, finish_reason: 'stop' }] });

it('validates actual JSON with constraints and rejects unsafe schema features', () => {
  const valid = outputCheck(formatted({
    type: 'object', additionalProperties: false, required: ['order'],
    properties: { order: { type: 'string', pattern: '^TMT-[0-9]+$' } },
  }))!;
  expect(valid(value('{"order":"TMT-1042"}'))).toBe(true);
  for (const invalid of ['no', '{}', '{"order":1}', '{"order":"hi"}', '{"order":"TMT-1","x":true}']) expect(valid(value(invalid))).toBe(false);
  for (const schema of [{ $ref: 'http://remote' }, { type: 'oops' }, { $async: true }, { pattern: '(?=foo)' }]) {
    expect(() => outputCheck(formatted(schema))).toThrow(BadRequestException);
  }
});
