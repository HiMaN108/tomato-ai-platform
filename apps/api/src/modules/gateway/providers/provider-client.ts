import type { ChatRequest, Chunk, Completion } from '../chat.types.js';
import { adaptRequest, createChunkNormaliser, normaliseCompletion } from './adapt.js';
import type { Target } from './catalogue.js';

/** For one attempt. Short enough that another provider still has time to answer. */
export const timeouts = { completion: 18_000, firstChunk: 10_000, nextChunk: 30_000 };

export type FailureReason = 'http' | 'timeout' | 'network' | 'client_left' | 'bad_response' | 'chaos' | 'unavailable';

interface Failure {
  /** Null when there was no HTTP answer. */
  status: number | null;
  reason: FailureReason;
  message: string;
  code?: string;
  retryAfterMs?: number;
}

/** reason is safe to log. message is not: it can quote the provider, and so the customer. */
export class ProviderError extends Error {
  readonly status: number | null;
  readonly reason: FailureReason;
  readonly code?: string;
  readonly retryAfterMs?: number;

  constructor(
    readonly provider: string,
    { status, reason, message, code, retryAfterMs }: Failure,
  ) {
    super(message);
    this.status = status;
    this.reason = reason;
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Aborts a call when the client leaves, or when the provider is silent for too long. */
class Deadline {
  private readonly controller = new AbortController();
  private timer?: NodeJS.Timeout;
  readonly signal: AbortSignal;

  constructor(client: AbortSignal) {
    this.signal = AbortSignal.any([client, this.controller.signal]);
  }

  start(ms: number): void {
    this.stop();
    this.timer = setTimeout(() => this.controller.abort(new DOMException(`No answer within ${ms} ms`, 'TimeoutError')), ms);
  }

  stop(): void {
    clearTimeout(this.timer);
  }
}

async function send(target: Target, request: ChatRequest, signal: AbortSignal): Promise<Response> {
  const { baseUrl, apiKey, name } = target.provider;
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    redirect: 'error',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify(adaptRequest(target, request)),
    signal,
  });
  if (!response.ok) {
    const retryAfter = Number.parseFloat(response.headers.get('retry-after') ?? '');
    throw new ProviderError(name, {
      status: response.status,
      reason: 'http',
      ...readError(await response.text()),
      ...(retryAfter > 0 && { retryAfterMs: retryAfter * 1000 }),
    });
  }
  return response;
}

function readError(body: string): { message: string; code?: string } {
  try {
    const parsed = JSON.parse(body) as unknown;
    // Gemini wraps its error in a list.
    const { error } = (Array.isArray(parsed) ? parsed[0] : parsed) as { error?: { message?: string; code?: unknown } };
    return { message: error?.message ?? 'Unknown provider error', ...(typeof error?.code === 'string' && { code: error.code }) };
  } catch {
    return { message: 'Provider returned an unreadable error' };
  }
}

function asProviderError(error: unknown, target: Target): ProviderError {
  if (error instanceof ProviderError) return error;
  const { name = '', message = 'Provider call failed' } = error instanceof Error ? error : {};
  let reason: FailureReason = 'bad_response';
  if (name === 'TimeoutError') reason = 'timeout';
  else if (name === 'AbortError') reason = 'client_left';
  else if (error instanceof TypeError) reason = 'network'; // how fetch reports connection problems
  return new ProviderError(target.provider.name, { status: null, reason, message });
}

export async function complete(target: Target, request: ChatRequest, client: AbortSignal): Promise<Completion> {
  const deadline = new Deadline(client);
  deadline.start(timeouts.completion);
  try {
    const response = await send(target, request, deadline.signal);
    const completion = (await response.json()) as Completion;
    if (!completion.choices?.[0]?.message) throw new Error('Provider returned no answer');
    return normaliseCompletion(completion);
  } catch (error) {
    throw asProviderError(error, target);
  } finally {
    deadline.stop();
  }
}

/**
 * Resolves once the first chunk has arrived. Until then nothing has been sent to the client,
 * so the caller is still free to try another provider.
 */
export async function openStream(target: Target, request: ChatRequest, client: AbortSignal): Promise<AsyncGenerator<Chunk>> {
  const deadline = new Deadline(client);
  deadline.start(timeouts.firstChunk);
  let chunks: AsyncGenerator<Chunk>;
  let first: IteratorResult<Chunk>;
  try {
    const response = await send(target, request, deadline.signal);
    if (!response.body) throw new Error('Provider returned an empty stream');
    chunks = readChunks(response.body, target);
    first = await chunks.next();
    if (first.done) throw new Error('Provider returned an empty stream');
  } catch (error) {
    throw asProviderError(error, target);
  } finally {
    deadline.stop();
  }

  return (async function* () {
    try {
      let next: IteratorResult<Chunk> = first;
      while (!next.done) {
        yield next.value; // no timer runs here, so a slow client is not mistaken for a slow provider
        deadline.start(timeouts.nextChunk);
        next = await chunks.next();
        deadline.stop();
      }
    } catch (error) {
      throw asProviderError(error, target);
    } finally {
      deadline.stop();
      await chunks.return(undefined);
    }
  })();
}

async function* readChunks(body: ReadableStream<Uint8Array>, target: Target): AsyncGenerator<Chunk> {
  const normalise = createChunkNormaliser();
  let finished = false;
  for await (const data of readEvents(body)) {
    if (data === '[DONE]') break;
    const raw = JSON.parse(data) as Chunk & { error?: { message?: string } };
    if (raw.error) throw new ProviderError(target.provider.name, { status: null, reason: 'bad_response', message: raw.error.message ?? 'Provider failed during the stream' });
    const chunk = normalise(raw);
    finished ||= chunk.choices.some((choice) => choice.finish_reason);
    if (chunk.choices.length > 0 || chunk.usage) yield chunk;
  }
  // Without this, an answer that was cut off would look complete.
  if (!finished) throw new Error('Provider ended the stream early');
}

/** Yields the text after each "data:" line. Network packets can split a line anywhere. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) if (line.startsWith('data:')) yield line.slice(5).trim();
  }
  if (buffer.startsWith('data:')) yield buffer.slice(5).trim();
}
