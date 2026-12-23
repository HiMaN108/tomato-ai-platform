import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

function positiveInt(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a positive whole number`);
  return value;
}

function positiveNumber(name: string): number {
  const value = Number(required(name));
  if (!(value > 0)) throw new Error(`${name} must be a number above 0`);
  return value;
}

/** Read once at startup, so bad configuration stops the app before it takes traffic. */
export const env = {
  redisUrl: required('REDIS_URL'),
  usdInr: positiveNumber('USD_INR'),
  dailyCapInr: positiveNumber('DAILY_CAP_INR'),
  production: process.env.NODE_ENV === 'production',
  port: positiveInt('PORT', 8080),
  databaseUrl: required('DATABASE_URL'),
  evalHooks: process.env.EVAL_HOOKS === 'true',
  sessionHours: positiveInt('SESSION_HOURS', 12),
};
