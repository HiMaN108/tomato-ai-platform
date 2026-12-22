import type { Chunk, Usage } from './chat.types.js';

const event = (data: unknown) => `data: ${JSON.stringify(data)}\n\n`;

/** Turns chunks into the exact text an OpenAI client expects. */
export async function* toSse(
  chunks: AsyncIterable<Chunk>,
  { id, model, includeUsage }: { id: string; model: string; includeUsage: boolean },
): AsyncGenerator<string> {
  const base = { id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model };
  let usage: Usage | null = null;
  try {
    for await (const chunk of chunks) {
      usage = chunk.usage ?? usage; // Gemini repeats a running total, so the last one counts
      if (chunk.choices.length > 0) yield event({ ...base, choices: chunk.choices, ...(includeUsage && { usage: null }) });
    }
    if (includeUsage && usage) yield event({ ...base, choices: [], usage });
    yield 'data: [DONE]\n\n';
  } catch {
    // Part of the answer has been sent, so the status code cannot change. No [DONE], because it is not complete.
    yield event({ error: { message: 'The provider stopped before finishing the answer', type: 'server_error', param: null, code: 'stream_interrupted' } });
  }
}
