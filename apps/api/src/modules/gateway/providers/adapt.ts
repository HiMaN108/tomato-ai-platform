import type { ChatRequest, Chunk, Completion, Message, ToolCall, Usage } from '../chat.types.js';
import type { ProviderName, Target } from './catalogue.js';

/**
 * Providers say they are OpenAI-compatible, but each differs a little. The differences live here,
 * as pure functions. All were seen in real responses on 22 Dec 2026, except the OpenAI token field.
 */

// Fields that reach a provider. Others, such as our own extensions, stay in the gateway.
const FORWARDED = [
  'tools', 'tool_choice', 'parallel_tool_calls', 'response_format', 'temperature', 'top_p', 'stop', 'seed',
  'frequency_penalty', 'presence_penalty', 'reasoning_effort', 'logprobs', 'top_logprobs', 'logit_bias',
];
// Optional settings a provider answers with a 400. Dropping one changes the answer slightly;
// sending it would fail the whole request.
const REJECTED: Record<ProviderName, string[]> = {
  groq: ['logprobs', 'top_logprobs', 'logit_bias'],
  gemini: ['logprobs', 'top_logprobs', 'logit_bias', 'seed', 'frequency_penalty', 'presence_penalty'],
  openai: [],
};

// Gemini needs its own signature on every past tool call. This documented value skips the check,
// which lets it continue a conversation that another provider started.
const NO_SIGNATURE = { google: { thought_signature: 'skip_thought_signature_validator' } };

export function adaptRequest({ provider, model }: Target, request: ChatRequest): Record<string, unknown> {
  const body: Record<string, unknown> = { model, messages: request.messages.map((m) => adaptMessage(provider.name, m)) };
  for (const field of FORWARDED) {
    if (request[field] != null && !REJECTED[provider.name].includes(field)) body[field] = request[field];
  }
  const maxTokens = request.max_completion_tokens ?? request.max_tokens;
  if (maxTokens != null) body[provider.name === 'openai' ? 'max_completion_tokens' : 'max_tokens'] = maxTokens;
  if (request.stream) {
    body.stream = true;
    body.stream_options = { include_usage: true }; // always, because we account for every request
  }
  return body;
}

function adaptMessage(provider: ProviderName, message: Message): Message {
  const adapted = { ...message };
  if (provider !== 'openai' && adapted.role === 'developer') adapted.role = 'system';
  if (provider === 'groq') delete adapted.name;
  if (adapted.tool_calls) {
    adapted.tool_calls = adapted.tool_calls.map(({ extra_content, ...call }) =>
      provider === 'gemini' ? { ...call, extra_content: extra_content ?? NO_SIGNATURE } : call,
    );
  }
  return adapted;
}

/** Keeps only standard fields. Reasoning is dropped because it can repeat private data. */
function cleanMessage({ role, content, refusal, tool_calls }: Partial<Message>): Partial<Message> {
  return {
    ...(role !== undefined && { role }),
    ...(content !== undefined && { content }),
    ...(refusal != null && { refusal }),
    ...(tool_calls?.length && { tool_calls }),
  };
}

/** Groq adds its internal timings to usage. */
function cleanUsage<T extends Usage | null | undefined>(usage: T): T | Usage | undefined {
  if (!usage) return usage;
  const { prompt_tokens, completion_tokens, total_tokens, prompt_tokens_details, completion_tokens_details } = usage;
  const counts = [prompt_tokens, completion_tokens, total_tokens];
  if (!counts.every((count) => Number.isSafeInteger(count) && count >= 0 && count <= 100_000_000) ||
      total_tokens < Math.max(prompt_tokens, completion_tokens)) return undefined;
  return {
    prompt_tokens,
    completion_tokens,
    total_tokens,
    ...(prompt_tokens_details != null && { prompt_tokens_details }),
    ...(completion_tokens_details != null && { completion_tokens_details }),
  };
}

// Gemini reports "stop" after a streamed tool call. Clients look for "tool_calls".
const finishReason = (reason: string, usedTools: boolean) => (usedTools && reason === 'stop' ? 'tool_calls' : reason);

export function normaliseCompletion(completion: Completion): Completion {
  return {
    choices: completion.choices.map(({ index, message, finish_reason }) => ({
      index: index ?? 0,
      message: { role: 'assistant', content: null, ...cleanMessage(message) },
      finish_reason: finishReason(finish_reason, Boolean(message.tool_calls?.length)),
    })),
    usage: cleanUsage(completion.usage),
  };
}

/** Tidies one stream. It remembers earlier chunks, so create one per stream. */
export function createChunkNormaliser(): (chunk: Chunk) => Chunk {
  const toolIds: string[] = [];

  // Gemini omits the index that clients use to join the pieces of a tool call.
  const withIndex = (call: ToolCall): ToolCall => {
    if (call.index !== undefined) {
      toolIds[call.index] ??= call.id ?? '';
      return call;
    }
    let index = call.id ? toolIds.indexOf(call.id) : toolIds.length - 1;
    if (index < 0) index = toolIds.push(call.id ?? '') - 1;
    return { ...call, index };
  };

  return (chunk) => ({
    choices: (chunk.choices ?? [])
      .map(({ index, delta, finish_reason }) => {
        const clean = cleanMessage({ ...delta, tool_calls: delta?.tool_calls?.map(withIndex) });
        return {
          index: index ?? 0,
          delta: clean,
          finish_reason: finish_reason ? finishReason(finish_reason, toolIds.length > 0) : null,
        };
      })
      .filter(({ delta, finish_reason }) => finish_reason || Object.keys(delta).length > 0),
    usage: cleanUsage(chunk.usage),
  });
}
