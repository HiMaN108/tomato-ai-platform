// G2: concurrent streams. Uses real provider credit unless the gateway points at a mock.
import { BASE, createTeam, parseSSE, user, unique } from '../lib/client.mjs';

const CONCURRENCY = Number(process.env.CONCURRENCY ?? 50);
const TOTAL = Number(process.env.REQUESTS ?? 200);
const TARGET = Number(process.env.TARGET_MS ?? 50);
const key = await createTeam({ rpm: 100000, budget_inr: Number(process.env.BUDGET_INR ?? 50) });
const overhead = [], firstByte = [], errors = {};
let next = 0;
const fail = (e) => { errors[e] = (errors[e] ?? 0) + 1; };

async function worker() {
  while (next++ < TOTAL) {
    const start = performance.now();
    try {
      const res = await fetch(`${BASE}/v1/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'auto', stream: true, max_tokens: 200, ...(process.env.CACHE === 'off' && { cache: false }), messages: user(`Say hello ${unique()}`) }),
        signal: AbortSignal.timeout(60000),
      });
      let text = '', first;
      const decoder = new TextDecoder();
      for await (const part of res.body) { first ??= performance.now() - start; text += decoder.decode(part, { stream: true }); }
      if (res.status !== 200) { fail(`HTTP ${res.status}`); continue; }
      if (!parseSSE(text).done) { fail('incomplete stream'); continue; }
      const h = res.headers.get('x-tomato-overhead-ms');
      if (h === null || !Number.isFinite(Number(h))) { fail('no overhead header'); continue; }
      overhead.push(Number(h)); firstByte.push(first);
    } catch (e) { fail(e.name); }
  }
}
const began = performance.now();
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

const pct = (xs, p) => xs.sort((a, b) => a - b)[Math.max(0, Math.ceil(xs.length * p) - 1)]?.toFixed(1) ?? 'n/a';
console.log(`${overhead.length}/${TOTAL} streams ok, ${CONCURRENCY} at a time, ${((performance.now() - began) / 1000).toFixed(1)} s`);
console.log(`gateway overhead ms  p50 ${pct(overhead, 0.5)}  p95 ${pct(overhead, 0.95)}  (reported by the gateway)`);
console.log(`first byte ms        p50 ${pct(firstByte, 0.5)}  p95 ${pct(firstByte, 0.95)}  (measured here, includes provider)`);
if (Object.keys(errors).length) console.log('errors', errors);
const ok = overhead.length === TOTAL && Number(pct(overhead, 0.95)) < TARGET;
console.log(ok ? `PASS: p95 under ${TARGET} ms` : 'FAIL');
process.exitCode = ok ? 0 : 1;
