import { BadRequestException } from '@nestjs/common';
import { parseBody } from './json.js';

it('handles the empty test hook body and Unicode JSON', () => {
  expect(parseBody(Buffer.alloc(0))).toBeUndefined();
  expect(parseBody(Buffer.from('{"food":"🍅 टमाटर"}'))).toEqual({ food: '🍅 टमाटर' });
});

it('rejects unsafe keys, invalid text and excess nesting before DTO transformation', () => {
  const inputs = ['{"__proto__":{}}', '{"constructor":{"prototype":{}}}', '1e999', '"\\u0000"', '"\\ud800"', '['.repeat(5000) + ']'.repeat(5000)];
  for (const text of inputs) expect(() => parseBody(Buffer.from(text))).toThrow(BadRequestException);
  expect(() => parseBody(Buffer.from([0xff, 0xff]))).toThrow(BadRequestException);
});
