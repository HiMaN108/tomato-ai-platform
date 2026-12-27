import { BadRequestException } from '@nestjs/common';

const decoder = new TextDecoder('utf8', { fatal: true });
const invalid = () => new BadRequestException('Send a valid UTF-8 JSON body with bounded nesting and standard field names');

/** Fastify permits a custom empty body for the test hook. Preserve prototype checks and
 * validate nesting before handed-off objects reach class-transformer or a JSON serializer. */
export function parseBody(bytes: Uint8Array): unknown {
  if (!bytes.length) return undefined;
  let result: unknown;
  try {
    result = JSON.parse(decoder.decode(bytes)) as unknown;
  } catch {
    throw invalid();
  }
  const validText = (text: string) => !text.includes('\0') && !/[\uD800-\uDFFF]/u.test(text);
  let count = 0;
  function check(value: unknown, depth: number): void {
    if (++count > 40_000 || depth > 32) throw invalid();
    if (typeof value === 'string' && !validText(value)) throw invalid();
    if (typeof value === 'number' && !Number.isFinite(value)) throw invalid();
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      if (value.length > 20_000) throw invalid();
      for (const item of value) check(item, depth + 1);
      return;
    }
    const record = value as Record<string, unknown>;
    for (const name of Object.keys(record)) {
      if (!validText(name) || name === '__proto__' || (name === 'constructor' && record[name] != null && Object.hasOwn(record[name] as object, 'prototype'))) throw invalid();
      check(record[name], depth + 1);
    }
  }
  check(result, 0);
  return result;
}
