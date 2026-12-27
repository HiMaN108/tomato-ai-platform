import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function positiveInt(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${name} must be a positive whole number`);
  return value;
}

function positiveNumber(name: string): number {
  const value = Number(required(name));
  if (!Number.isFinite(value) || !(value > 0)) throw new Error(`${name} must be a number above 0`);
  return value;
}

if (process.env.NODE_ENV === 'production' && process.env.SERVICE_ROLE !== 'worker' && !process.env.PUBLIC_ORIGINS) {
  throw new Error('Set PUBLIC_ORIGINS to the public dashboard origin');
}
const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
if (!Number.isSafeInteger(proxyHops) || proxyHops < 0 || proxyHops > 4) throw new Error('TRUST_PROXY_HOPS must be between 0 and 4');
const mcpAdminToken = process.env.MCP_ADMIN_TOKEN;
if (mcpAdminToken && (mcpAdminToken.length < 32 || /\s/.test(mcpAdminToken) || mcpAdminToken.startsWith('tmt_'))) {
  throw new Error('MCP_ADMIN_TOKEN must be an independent random token of at least 32 characters');
}
const origins = (process.env.PUBLIC_ORIGINS ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000,http://127.0.0.1:3000'))
  .split(',').map((value) => value.trim()).filter(Boolean);
for (const origin of origins) {
  const url = new URL(origin);
  if (process.env.NODE_ENV === 'production' && !['localhost','127.0.0.1','[::1]'].includes(url.hostname) && url.protocol !== 'https:') {
    throw new Error('Public dashboard origins must use HTTPS');
  }
  if (url.origin !== origin || !/^https?:\/\//.test(origin)) throw new Error('PUBLIC_ORIGINS must be a comma-separated list of HTTP origins');
}

const role = process.env.SERVICE_ROLE ?? 'all';
if (!['all', 'api', 'gateway', 'control', 'agent', 'worker'].includes(role)) throw new Error('Invalid SERVICE_ROLE');
const inApi = role === 'all' || role === 'api';
export const services = {
  gateway: inApi || role === 'gateway',
  control: inApi || role === 'control',
  agent: inApi || role === 'agent',
  worker: role === 'all' || role === 'worker',
};

/** Read once at startup, so bad configuration stops the app before it takes traffic. */
export const env = {
  origins,
  dbConnections: positiveInt('DB_POOL_SIZE', 12),
  role,
  proxyHops,
  mcpAdminToken,
  mcpEnabled: process.env.MCP_ENABLED === 'true',
  redisUrl: required('REDIS_URL'),
  /** A slower lookup counts as a miss, so the cache can never make a request wait. */
  cacheBudgetMs: positiveInt('CACHE_BUDGET_MS', 40),
  usdInr: positiveNumber('USD_INR'),
  dailyCapInr: positiveNumber('DAILY_CAP_INR'),
  production: process.env.NODE_ENV === 'production',
  port: positiveInt('PORT', 8080),
  databaseUrl: required('DATABASE_URL'),
  evalHooks: process.env.EVAL_HOOKS === 'true',
  sessionHours: positiveInt('SESSION_HOURS', 12),
};
