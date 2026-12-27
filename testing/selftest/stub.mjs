// A fake gateway used only to check the tests themselves. It calls no LLM and is never deployed.
// BREAK=<feature> disables one feature, so run.mjs can prove the matching tests fail.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const broken = process.env.BREAK ?? '';
const teams = new Map(), traces = new Map();
const NAMES = ['alpha', 'beta'];
const PII = /[\w.]+@[\w.]+\w|\b[A-Z]{5}\d{4}[A-Z]\b|\b\d{4} \d{4} \d{4}\b|(?:\+91 ?)?\b[6-9]\d{4} ?\d{5}\b|[०-९]{10}/g;
const norm = (s) => s.toLowerCase().replace("what's", 'what is').replace(' city', '')
  .replace('what are the steps to', 'how do i').replace('tell me about', 'what is')
  .replace('which planet is the largest', 'what is the largest planet').replace('?', '');

createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const send = (status, body, h = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...h }); res.end(JSON.stringify(body)); };
  const err = (status, code, h) => send(status, { error: { message: code, type: 'error', code } }, h);
  if (req.url === '/api/eval/providers') return send(200, { providers: NAMES });
  if (req.url === '/api/eval/team') {
    const key = randomUUID(); teams.set(key, { ...(raw && JSON.parse(raw)), n: 0, spent: 0, cache: new Set() });
    return send(200, { api_key: key });
  }
  const key = req.headers.authorization?.slice(7), team = teams.get(key);
  if (!team) return err(401, 'invalid_api_key');
  if (req.url.startsWith('/api/traces/')) { const t = traces.get(req.url.slice(12)); return t ? send(200, t) : err(404, 'not_found'); }

  const body = JSON.parse(raw);
  if (!Array.isArray(body.messages)) return err(400, 'invalid_request');
  if (broken !== 'rpm' && team.rpm && ++team.n > team.rpm) return err(429, 'rate_limit_exceeded', { 'retry-after': '60' });
  if (broken !== 'budget' && team.budget_inr !== undefined && team.spent >= team.budget_inr) return err(429, 'budget_exceeded');
  team.spent += 0.001;

  const original = body.messages.at(-1).content;
  const text = broken === 'pii' ? original : original.replace(PII, '[REDACTED]');
  if (broken !== 'topics' && team.blocked_topics && /vote|election/.test(text)) return err(400, 'content_policy_violation');

  const down = req.headers['x-tomato-chaos']?.split('=')[1];
  if (broken === 'fallback' && down) return err(503, 'all_providers_failed');
  const provider = NAMES.find((n) => n !== down), id = randomUUID();
  const store = broken === 'isolation' ? teams : team.cache;
  const question = broken === 'cache-guard' ? norm(text).replace(/\d+|\bnot /g, '') : norm(text);
  const has = store === teams ? (globalThis.shared ??= new Set()) : store;
  const skip = body.cache === false || body.temperature > 0;
  const hit = !skip && text === original && has.has(question) || (broken === 'cache-guard' && has.has(question));
  has.add(question);

  const head = { 'x-tomato-request-id': id, 'x-tomato-provider': provider, 'x-tomato-fallback': String(down === NAMES[0]),
    'x-tomato-cache': skip ? 'bypass' : hit ? 'hit' : 'miss', 'x-tomato-overhead-ms': '1.5' };
  const usage = { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 };
  traces.set(id, { input: text, route: 'auto', provider, prompt_tokens: 5, completion_tokens: 5, cost_inr: 0.001, latency_ms: 2, cache_hit: hit, fallback: false });

  const isTool = body.tools && body.messages.at(-1).role === 'user';
  const message = { role: 'assistant', content: isTool ? null
    : body.response_format ? JSON.stringify(broken === 'schema' ? { intent: 'maybe' } : { intent: 'refund', order_id: 'TMT-1042' }) : text };
  if (isTool) message.tool_calls = [{ index: 0, id: 'call_1', type: 'function', function: { name: 'get_order', arguments: '{"order_id":"TMT-1042"}' } }];
  const finish_reason = isTool ? 'tool_calls' : 'stop';
  if (!body.stream) return send(200, { id, object: 'chat.completion', model: 'stub', choices: [{ index: 0, message, finish_reason }], usage }, head);

  res.writeHead(200, { ...head, 'content-type': 'text/event-stream' });
  const chunk = (choices, extra) => res.write(`data: ${JSON.stringify({ id, object: 'chat.completion.chunk', model: 'stub', choices, ...extra })}\n\n`);
  chunk([{ index: 0, delta: message, finish_reason: null }]);
  chunk([{ index: 0, delta: {}, finish_reason }]);
  chunk([], { usage });
  res.end(broken === 'stream' ? '' : 'data: [DONE]\n\n');
}).listen(Number(process.env.PORT ?? 8099), () => console.log('stub ready'));
