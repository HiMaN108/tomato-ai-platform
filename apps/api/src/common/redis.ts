import { Redis, type RedisOptions } from 'ioredis';
import { env } from '../config/env.js';

function connect(options: RedisOptions): Redis {
  const redis = new Redis(env.redisUrl, options);
  let down = false;
  redis.on('error', (error: Error & { code?: string }) => {
    if (!down) console.error(JSON.stringify({ event: 'redis_down', reason: error.code && /^[A-Z_]{1,32}$/.test(error.code) ? error.code : 'unavailable' }));
    down = true;
  });
  redis.on('ready', () => {
    if (down) console.log(JSON.stringify({ event: 'redis_back' }));
    down = false;
  });
  return redis;
}

/** For requests: fails within 250 ms instead of making a customer wait for Redis. */
export const connectFast = () => connect({ enableOfflineQueue: false, maxRetriesPerRequest: 0, commandTimeout: 250 });

/** For background workers that wait for new events. */
export const connectBlocking = () => connect({ maxRetriesPerRequest: null });
