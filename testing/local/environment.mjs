// Preload only for local QA. Must run before the API reads .env, including when seeding.
const db = process.env.QA_DATABASE ?? 'tomato_ai_qa_1226';
if (!/^tomato_ai_qa[_a-z0-9]*$/.test(db)) throw Error('QA_DATABASE must be a local tomato_ai_qa database');
const port = process.env.QA_PORT ?? '8081';
const web = process.env.QA_WEB_PORT ?? '3000';
const fixtures = process.env.QA_FIXTURE_PORT ?? '8082';
Object.assign(process.env, {
  DATABASE_URL: `postgres://localhost:5432/${db}`, REDIS_URL: `redis://localhost:6380/${process.env.QA_REDIS_DB ?? 13}`, PORT: port,
  SERVICE_ROLE: 'all', TRUST_PROXY_HOPS: '0', OFFLINE_QA: 'true', EVAL_WORKER: 'on',
  MCP_ENABLED: 'true', MCP_ADMIN_TOKEN: 'offline-qa-analytics-read-only-fixture',
  PUBLIC_ORIGINS: `http://localhost:${web},http://127.0.0.1:${web}`,
  NODE_ENV: 'test', SEED_ADMIN_PASSWORD: 'Admin@12345', SEED_TEAM_PASSWORD: 'Team@12345',
  GROQ_API_KEY: 'local-groq', GEMINI_API_KEY: 'local-gemini', OPENAI_API_KEY: '',
  USD_INR: '93', DAILY_CAP_INR: '200', EVAL_HOOKS: 'true', HOST: '127.0.0.1',
});
const localFetch = globalThis.fetch;
globalThis.fetch = (url, init) => {
  const headers = new Headers(init?.headers);
  const credential = headers.get('authorization');
  if (credential !== 'Bearer local-groq' && credential !== 'Bearer local-gemini') throw Error('External access disabled in QA');
  if (!String(url).endsWith('/chat/completions')) throw Error('Unexpected outbound request in QA');
  return localFetch(`http://127.0.0.1:${fixtures}/chat/completions`, { ...init, redirect: 'error' });
};
