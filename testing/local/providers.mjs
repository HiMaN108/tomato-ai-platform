// Only the paid upstream is simulated. The actual HTTP gateway, adapters, database,
// routing, tools, cache, queues, auth and dashboards run unchanged.
import { createServer } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';

function reply({ messages, response_format, tools = [], model, tool_choice }) {
  const system = messages.find((m) => m.role === 'system')?.content ?? '';
  const question = messages.findLast((m) => m.role === 'user')?.content ?? '';
  const last = messages.at(-1);
  const all = JSON.stringify(messages);
  const text = (content) => ({ role: 'assistant', content });
  const tool = (name, args) => ({
    role: 'assistant', content: null, tool_calls: [{ id: 'call_' + randomUUID().replaceAll('-', ''), type: 'function', function: { name, arguments: JSON.stringify(args) } }],
  });
  if (system.startsWith('You are a topic classifier.')) {
    if (all.includes('simulate undecidable')) return text('unknown');
    return text(/parliament|prime minister/i.test(question) ? 'BLOCK' : 'ALLOW');
  }
  if (response_format) {
    if (all.includes('always malformed') || (all.includes('fail once') && !question.startsWith('The previous answer'))) return text('not JSON');
    if (response_format.json_schema?.name === 'ticket') return text(JSON.stringify({ intent: 'refund', order_id: 'TMT-1042' }));
    return text('{"ok":true}');
  }
  if (tools.length) {
    const order = question.match(/TMT-\d+/)?.[0] ?? 'TMT-1042';
    if (last.role !== 'tool') return tool('get_order', { order_id: order });
    const result = JSON.parse(last.content);
    if (tools.length === 1) return text(`The order is ${result.status}.`);
    if (result.eligible && !result.refunded && tool_choice?.function?.name === 'issue_refund') return tool('issue_refund', { order_id: order });
    return text(result.refunded ? 'Your refund has been recorded for this order.' : result.eligible ? 'Your order qualifies for a refund. Please confirm to proceed.' : 'This order is not eligible for a refund.');
  }
  if (/repeat this text exactly/i.test(question)) return text(question.replace(/^.*exactly:\s*/i, ''));
  if (/capital.*france/i.test(question)) return text('Paris');
  if (/classify|label|intent/i.test(system)) {
    if (/refund|money back|damaged|broken/i.test(question)) return text('refund');
    if (/track|where|late/i.test(question)) return text(/tracking/i.test(system) && !model.endsWith('-20b') ? 'tracking' : 'other');
    return text('other');
  }
  return text(String(question || 'Hello').slice(0, 300));
}

// A phrase like "busy once abc" makes that phrase's first request hit a provider rate limit.
const refused = new Set();

const server = createServer(async (req, res) => {
  try {
    if (req.method !== 'POST' || !['Bearer local-groq', 'Bearer local-gemini'].includes(req.headers.authorization)) return res.writeHead(401).end();
    let data = '';
    req.setEncoding('utf8');
    for await (const part of req) data += part;
    const request = JSON.parse(data);
    if (/9876543210|९८७६५४३२१०|asha.test@example.com|ABCDE1234F|1234 5678 9012|98765 43210/.test(data)) {
      console.error('Unredacted fixture reached a provider');
      return res.writeHead(400).end();
    }
    const busy = data.match(/busy once \w+/)?.[0];
    if (busy && !refused.has(busy)) {
      refused.add(busy);
      return res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '2' }).end('{"error":{"message":"Slow down"}}');
    }
    const message = reply(request);
    const finish_reason = message.tool_calls ? 'tool_calls' : /cut short/.test(data) && request.max_tokens < 10 ? 'length' : 'stop';
    const prompt_tokens = Math.ceil(data.length / 4);
    const completion_tokens = Math.ceil(JSON.stringify(message).length / 4);
    const usage = { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens };
    await wait(request.model.includes('gemini') ? 38 : 22);
    if (!request.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ choices: [{ index: 0, message, finish_reason }], usage }));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (event) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    send({ choices: [{ index: 0, delta: message, finish_reason: null }] });
    await wait(80);
    if (res.destroyed) return;
    send({ choices: [{ index: 0, delta: {}, finish_reason }] });
    send({ choices: [], usage });
    res.end('data: [DONE]\n\n');
  } catch {
    res.writeHead(400).end();
  }
});
const port = Number(process.env.QA_FIXTURE_PORT ?? 8082);
server.listen(port, process.env.FIXTURE_HOST ?? '127.0.0.1', () => console.log(`Offline provider fixtures ready on ${port}`));
