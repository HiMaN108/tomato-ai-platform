import { BadRequestException } from '@nestjs/common';
import type { ChatRequest } from './chat.types.js';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Checks what the gateway depends on. Providers check the rest, so new OpenAI options keep working. */
export function parseChatRequest(body: unknown): ChatRequest {
  const fail = (message: string): never => {
    throw new BadRequestException(message);
  };
  if (!isObject(body)) return fail('The request body must be a JSON object');
  const { model, messages, stream, stream_options, n, tools } = body;

  if (typeof model !== 'string' || !model) fail('model is required. Use "auto" to let the gateway choose');
  if (!Array.isArray(messages) || messages.length === 0) return fail('messages must be a list with at least one message');
  if (!messages.every((m) => isObject(m) && typeof m.role === 'string')) fail('Every message must be an object with a role');
  if (!messages.every((m: Record<string, unknown>) => m.tool_calls == null || (Array.isArray(m.tool_calls) && m.tool_calls.every(isObject)))) {
    fail('tool_calls must be a list of objects');
  }
  if (stream != null && typeof stream !== 'boolean') fail('stream must be true or false');
  if (stream_options != null && !isObject(stream_options)) fail('stream_options must be an object');
  if (tools != null && !Array.isArray(tools)) fail('tools must be a list');
  if (n != null && n !== 1) fail('Only n = 1 is supported');
  return body as unknown as ChatRequest;
}
