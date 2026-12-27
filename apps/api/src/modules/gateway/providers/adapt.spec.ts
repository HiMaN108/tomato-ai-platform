import type { ChatRequest, Chunk } from '../chat.types.js';
import { adaptRequest, createChunkNormaliser, normaliseCompletion } from './adapt.js';
import type { ProviderName, Target } from './catalogue.js';

const model = { model: 'm', usdPerMillion: { input: 1, output: 1 }, quality: 1, typicalMs: 1 };
const target = (name: ProviderName): Target => ({ provider: { name, baseUrl: '', apiKey: '' }, ...model });
const call = { id: 'a', type: 'function', function: { name: 'f', arguments: '{}' } };
const request: ChatRequest = {
  model: 'auto', max_tokens: 50, logprobs: true, our_extension: 1, stream: true,
  messages: [{ role: 'developer', content: 'x', name: 'bob' }, { role: 'assistant', content: null, tool_calls: [call] }],
};
type Body = { messages: Record<string, unknown>[]; [field: string]: unknown };

describe('adaptRequest', () => {
  it('sends the chosen model, always asks for usage, and keeps our own fields back', () => {
    const body = adaptRequest(target('gemini'), request);
    expect(body).toMatchObject({ model: 'm', max_tokens: 50, stream_options: { include_usage: true } });
    expect(body).not.toHaveProperty('our_extension');
  });

  it('removes what Groq rejects', () => {
    const body = adaptRequest(target('groq'), request) as Body;
    expect(body).not.toHaveProperty('logprobs');
    expect(body.messages[0]).toEqual({ role: 'system', content: 'x' });
  });

  it('removes what Gemini rejects, but only for Gemini', () => {
    expect(adaptRequest(target('gemini'), { ...request, seed: 1 })).not.toHaveProperty('seed');
    expect(adaptRequest(target('groq'), { ...request, seed: 1 })).toHaveProperty('seed', 1);
  });

  it('gives Gemini a signature only where one is missing', () => {
    const signed = { ...call, extra_content: { google: { thought_signature: 'real' } } };
    const body = adaptRequest(target('gemini'), { ...request, messages: [{ role: 'assistant', tool_calls: [call, signed] }] }) as Body;
    const calls = body.messages[0].tool_calls as (typeof signed)[];
    expect(calls[0].extra_content.google.thought_signature).toBe('skip_thought_signature_validator');
    expect(calls[1].extra_content.google.thought_signature).toBe('real');
  });

  it("does not send Gemini's signatures to others, and leaves the caller's request unchanged", () => {
    const messages = [{ role: 'assistant', tool_calls: [{ ...call, extra_content: {} }] }];
    const body = adaptRequest(target('openai'), { ...request, messages }) as Body;
    expect(body.messages[0].tool_calls).toEqual([call]);
    expect(body.max_completion_tokens).toBe(50);
    expect(messages[0].tool_calls[0]).toHaveProperty('extra_content');
  });
});

describe('responses', () => {
  it('treats invalid provider counts as missing so the ledger falls back to an estimate', () => {
    const usage = { prompt_tokens: 5, completion_tokens: -3, total_tokens: 2 };
    expect(normaliseCompletion({ choices: [], usage }).usage).toBeUndefined();
    expect(createChunkNormaliser()({ choices: [], usage: { ...usage, completion_tokens: NaN } }).usage).toBeUndefined();
  });

  it('drops reasoning from a completion', () => {
    const { choices } = normaliseCompletion({
      choices: [{ index: 0, message: { role: 'assistant', content: 'hi', reasoning: 'secret' }, finish_reason: 'stop' }],
    });
    expect(choices[0].message).toEqual({ role: 'assistant', content: 'hi' });
  });

  it('adds tool call indexes and corrects the finish reason', () => {
    const normalise = createChunkNormaliser();
    const chunk = (delta: object, finish_reason: string | null = null): Chunk => ({ choices: [{ index: 0, delta, finish_reason }] });
    const index = (c: Chunk) => normalise(c).choices[0].delta.tool_calls?.[0].index;
    expect(index(chunk({ tool_calls: [call] }))).toBe(0);
    expect(index(chunk({ tool_calls: [{ ...call, id: 'b' }] }))).toBe(1);
    expect(normalise(chunk({}, 'stop')).choices[0].finish_reason).toBe('tool_calls');
  });

  it('drops chunks that contained only reasoning', () => {
    expect(createChunkNormaliser()({ choices: [{ index: 0, delta: { reasoning: 'x' }, finish_reason: null }] }).choices).toEqual([]);
  });
});
