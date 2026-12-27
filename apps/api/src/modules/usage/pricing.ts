import type { ChatRequest, Usage } from '../gateway/chat.types.js';
import { priceOf, type Model } from '../gateway/providers/catalogue.js';

/** Money is counted in whole micro-rupees (₹1 = 1,000,000), because fractions lose accuracy when added up. */
export const MICRO = 1_000_000;

/**
 * Some providers count hidden reasoning only in the total, but still charge for it as output.
 * So everything that is not prompt is priced as output.
 */
export function costMicroInr(model: Model, usage: Usage, usdInr: number): number {
  const output = Math.max(usage.completion_tokens, usage.total_tokens - usage.prompt_tokens);
  const price = priceOf(model);
  // Dollars per million tokens equals micro-dollars per token.
  return Math.ceil((usage.prompt_tokens * price.input + output * price.output) * usdInr);
}

/** About four bytes per token. Bytes, not letters, because Hindi text needs more tokens per letter. */
export const estimateTokens = (text: string): number => Math.ceil(Buffer.byteLength(text) / 4);

const DEFAULT_OUTPUT = 500;

/** Held while the request runs, and replaced by the real usage afterwards. */
export function estimateUsage(request: ChatRequest): Usage {
  const prompt_tokens = estimateTokens(JSON.stringify([request.messages, request.tools ?? null]));
  const limit = Number(request.max_completion_tokens ?? request.max_tokens ?? DEFAULT_OUTPUT);
  const completion_tokens = limit > 0 ? Math.min(limit, DEFAULT_OUTPUT) : DEFAULT_OUTPUT;
  return { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens };
}
