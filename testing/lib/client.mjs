export const BASE = (process.env.BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '');
const TIMEOUT = Number(process.env.TIMEOUT_MS ?? 60000);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const user = (content) => [{ role: 'user', content }];
export const unique = () => Math.random().toString(36).slice(2, 8);

export async function http(path, { method = 'GET', key, body, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...(key && { authorization: `Bearer ${key}` }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { /* not JSON, e.g. SSE */ }
  return { status: res.status, headers: res.headers, text, json };
}

export async function createTeam(options) {
  const r = await http('/api/eval/team', { method: 'POST', body: options ?? {} });
  if (r.status >= 300 || !r.json?.api_key) throw new Error(`team creation failed: ${r.status} ${r.text}`);
  return r.json.api_key;
}

export const providers = async () => (await http('/api/eval/providers')).json?.providers ?? [];

export function chat(key, body, headers) {
  // Reasoning models spend part of max_tokens on hidden tokens, so do not go very low.
  return http('/v1/chat/completions', {
    method: 'POST', key, headers, body: { model: 'auto', max_tokens: 400, ...body },
  });
}

export const content = (r) => r.json?.choices?.[0]?.message?.content ?? '';

/** Parse a complete SSE body into its JSON chunks. */
export function parseSSE(text) {
  const data = text.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim());
  return { done: data.at(-1) === '[DONE]', chunks: data.filter((d) => d !== '[DONE]').map((d) => JSON.parse(d)) };
}
