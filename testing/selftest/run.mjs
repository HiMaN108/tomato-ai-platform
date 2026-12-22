// Checks the tests: all must pass on a working stub, and each broken feature must be caught.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const FIRST_PORT = Number(process.env.PORT ?? 8099);
const PARALLEL = 4;
const all = ['01-contract', '02-resilience', '03-limits', '04-guardrails', '05-cache'];
// [feature to break, suite that must notice]
const cases = [['', null], ['stream', '01-contract'], ['fallback', '02-resilience'], ['rpm', '03-limits'], ['budget', '03-limits'],
  ['pii', '04-guardrails'], ['topics', '04-guardrails'], ['schema', '04-guardrails'], ['cache-guard', '05-cache'], ['isolation', '05-cache']];
let bad = 0;

async function check([feature, suite], port) {
  const name = feature ? `break ${feature}` : 'working stub';
  const stub = spawn(process.execPath, ['selftest/stub.mjs'], { cwd, env: { ...process.env, PORT: port, BREAK: feature }, stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(stub, 'exit');
  const started = await Promise.race([once(stub.stdout, 'data').then(() => true), exited.then(() => false)]);
  if (!started) { bad++; console.log(`BAD ${name}: stub could not start on port ${port}`); return; }

  const files = (suite ? [suite] : all).map((s) => `suites/${s}.test.mjs`);
  const run = spawn(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=tap', ...files], { cwd, env: { ...process.env, BASE_URL: `http://localhost:${port}` } });
  let out = ''; run.stdout.on('data', (d) => { out += d; });
  await once(run, 'close');
  stub.kill(); await exited;

  const [pass, fail] = ['pass', 'fail'].map((w) => Number(out.match(new RegExp(`^# ${w} (\\d+)`, 'm'))?.[1] ?? 0));
  // A crashed stub would also make tests fail, so connection errors do not count as catching the fault.
  const ok = !out.includes('fetch failed') && (feature ? fail > 0 : fail === 0 && pass > 0);
  if (!ok) { bad++; console.log(out); }
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}: ${pass} passed, ${fail} failed`);
}

const queue = cases.map((c, i) => [c, FIRST_PORT + i]);
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (let job; (job = queue.shift());) await check(...job);
}));
process.exitCode = bad ? 1 : 0;
