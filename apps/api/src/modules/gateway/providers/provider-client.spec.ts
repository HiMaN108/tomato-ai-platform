import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { ChatRequest, Chunk } from '../chat.types.js';
import { toSse } from '../sse.js';
import type { Target } from './catalogue.js';
import { complete, openStream, timeouts } from './provider-client.js';

const model = { model: 'm', usdPerMillion: { input: 1, output: 1 }, quality: 1, typicalMs: 1 };
const request: ChatRequest = { model: 'm', messages: [{ role: 'user', content: 'hi' }], stream: true };
const never = new AbortController().signal;
const text = (content: string) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: null }] })}\n\n`;
const stop = 'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n';
const original = { ...timeouts };

let server: Server | undefined;
async function provider(handler: RequestListener): Promise<Target> {
  server = createServer(handler);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { provider: { name: 'groq', baseUrl: `http://127.0.0.1:${port}`, apiKey: 'k' }, ...model };
}
async function read(chunks: AsyncIterable<Chunk>): Promise<string> {
  let all = '';
  for await (const c of chunks) all += (c.choices[0]?.delta.content as string | undefined) ?? '';
  return all;
}
afterEach(() => {
  Object.assign(timeouts, original);
  server?.closeAllConnections();
  server?.close();
});

it('joins events and characters that arrive split across packets', async () => {
  const bytes = Buffer.from(text('नमस्ते') + text(' ok') + stop + 'data: [DONE]\n\n');
  const target = await provider((_, res) => {
    let at = 0;
    const timer = setInterval(() => {
      if (at >= bytes.length) { clearInterval(timer); res.end(); return; }
      res.write(bytes.subarray(at, (at += 11)));
    }, 1);
  });
  expect(await read(await openStream(target, request, never))).toBe('नमस्ते ok');
});

it.each([429, 500])('reports a %i before any chunk is delivered', async (status) => {
  const target = await provider((_, res) => res.writeHead(status).end('{"error":{"message":"no"}}'));
  await expect(openStream(target, request, never)).rejects.toMatchObject({ provider: 'groq', status, message: 'no' });
});

it('gives up on a silent provider', async () => {
  timeouts.firstChunk = 50;
  timeouts.completion = 50;
  const target = await provider(() => {});
  await expect(openStream(target, request, never)).rejects.toMatchObject({ reason: 'timeout' });
  await expect(complete(target, request, never)).rejects.toMatchObject({ reason: 'timeout' });
});

it('gives up when a stream stalls halfway', async () => {
  timeouts.nextChunk = 50;
  const target = await provider((_, res) => void res.write(text('a')));
  await expect(read(await openStream(target, request, never))).rejects.toMatchObject({ reason: 'timeout' });
});

it('reports a provider that cannot be reached', async () => {
  const target: Target = { provider: { name: 'groq', baseUrl: 'http://127.0.0.1:1', apiKey: 'k' }, ...model };
  await expect(complete(target, request, never)).rejects.toMatchObject({ reason: 'network' });
});

it('does not present a cut-off answer as complete', async () => {
  const target = await provider((_, res) => res.end(text('half an ans')));
  let sent = '';
  for await (const part of toSse(await openStream(target, request, never), { id: 'x', model: 'm', includeUsage: false })) sent += part;
  expect(sent).toContain('stream_interrupted');
  expect(sent).not.toContain('[DONE]');
});

it('stops the provider when the client leaves', async () => {
  let closed: () => void;
  const providerClosed = new Promise<void>((resolve) => { closed = resolve; });
  const target = await provider((_, res) => { res.on('close', closed); res.write(text('a')); });
  const client = new AbortController();
  const chunks = await openStream(target, request, client.signal);
  await chunks.next();
  client.abort();
  await expect(chunks.next()).rejects.toMatchObject({ reason: 'client_left' });
  await providerClosed;
});
