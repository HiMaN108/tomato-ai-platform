import { BadRequestException } from '@nestjs/common';
import { Ajv, type ValidateFunction } from 'ajv';
import { fastFormats } from 'ajv-formats/dist/formats.js';
import { RE2JS } from 're2js';
import { sha256 } from '../../common/crypto.js';
import type { ChatRequest, Completion } from '../gateway/chat.types.js';

const validators = new Map<string, ValidateFunction>();
const MAX_SCHEMA_BYTES = 16_384;
const MAX_OUTPUT_BYTES = 262_144;

function reject(): never {
  throw new BadRequestException('Invalid or unsupported JSON schema. Use a bounded, self-contained schema.');
}

// Caller-supplied patterns must not run on the JavaScript backtracking regex engine.
const regExp = Object.assign((pattern: string) => {
  if (pattern.length > 256) reject();
  const expression = RE2JS.compile(pattern);
  return { test: (value: string) => expression.matcher(value).find() };
}, { code: 'RE2JS' });

function compile(schema: object): ValidateFunction {
  const text = JSON.stringify(schema);
  if (Buffer.byteLength(text) > MAX_SCHEMA_BYTES) reject();
  const key = sha256(text);
  const known = validators.get(key);
  if (known) return known;

  // Prevent recursion, network resolution, large code generation and quadratic uniqueness checks.
  let nodes = 0;
  function check(value: unknown, depth = 0): void {
    if (depth > 18 || ++nodes > 600) reject();
    if (value && typeof value === 'object') {
      for (const [name, child] of Object.entries(value)) {
        if (['$ref', '$dynamicRef', '$recursiveRef', '$async', '$id', 'patternProperties', 'uniqueItems', '__proto__'].includes(name)) reject();
        check(child, depth + 1);
      }
    }
  }
  check(schema);
  try {
    const ajv = new Ajv({
      code: { regExp }, strict: true, strictTypes: false, strictTuples: false,
      ownProperties: true, logger: false, addUsedSchema: false,
    });
    for (const name of ['date', 'time', 'date-time', 'uuid', 'email', 'ipv4', 'ipv6', 'hostname'] as const) {
      ajv.addFormat(name, fastFormats[name]);
    }
    const validate = ajv.compile(schema);
    if (validators.size >= 128) validators.delete(validators.keys().next().value!);
    validators.set(key, validate);
    return validate;
  } catch {
    return reject();
  }
}

export type OutputCheck = (value: Completion) => boolean;

export function outputCheck(request: ChatRequest): OutputCheck | undefined {
  const format = request.response_format as { type?: string; json_schema?: { name?: string; schema?: object } } | undefined;
  if (format == null || format.type === 'text') return;
  if (format.type !== 'json_schema' && format.type !== 'json_object') throw new BadRequestException('Unsupported response_format');
  if (format.type === 'json_schema' && (typeof format.json_schema?.name !== 'string' || !/^[\w-]{1,64}$/.test(format.json_schema.name))) reject();
  const schema = format.type === 'json_object' ? { type: 'object' } : format.json_schema?.schema;
  if (!schema || Array.isArray(schema) || typeof schema !== 'object') reject();
  const validate = compile(schema);
  return ({ choices }) => {
    const choice = choices[0];
    if (choice?.finish_reason === 'tool_calls' && choice.message.tool_calls?.length && request.tools) return true;
    const content = choice?.message.content;
    if (typeof content !== 'string' || Buffer.byteLength(content) > MAX_OUTPUT_BYTES || choice.finish_reason !== 'stop') return false;
    try {
      return validate(JSON.parse(content)) === true;
    } catch {
      return false;
    }
  };
}

export function repairRequest(request: ChatRequest): ChatRequest {
  // Do not expose the failed response to another provider on fallback.
  return {
    ...request, stream: false,
    messages: [...request.messages, {
      role: 'user', content: 'The previous answer did not satisfy the requested JSON format. Answer again with only valid JSON matching the supplied schema. No code fences or commentary.',
    }],
  };
}
