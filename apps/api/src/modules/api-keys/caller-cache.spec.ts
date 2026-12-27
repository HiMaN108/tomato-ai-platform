import { EventEmitter } from 'node:events';
import type { Redis } from 'ioredis';
import type { Caller } from '../gateway/gateway.service.js';
import { CallerCache } from './caller-cache.js';

async function setup() {
  const redis = Object.assign(new EventEmitter(), {
    options: { db: 13 }, status: 'ready', subscribe: vi.fn(async () => 1), publish: vi.fn(async () => 1),
  });
  const connection = redis as unknown as Redis;
  const cache = new CallerCache(connection, connection);
  cache.onApplicationBootstrap();
  await Promise.resolve();
  return { redis, cache, caller: { teamId: 'team' } as Caller };
}

it('does not cache negative results and invalidates updated or revoked callers', async () => {
  const { redis, cache, caller } = await setup();
  const read = vi.fn(async () => caller);
  await cache.find('digest', async () => null);
  await cache.find('digest', read);
  await cache.find('digest', read);
  expect(read).toHaveBeenCalledTimes(1);
  await cache.invalidate('team');
  expect(redis.publish).toHaveBeenCalledWith('tomato:caller-changed:13', 'team');
  await cache.find('digest', read);
  redis.emit('message', 'tomato:caller-changed:13', 'team');
  await cache.find('digest', read);
  expect(read).toHaveBeenCalledTimes(3);
});

it('discards in-flight reads after revocation and stops caching without Redis', async () => {
  const { redis, cache, caller } = await setup();
  const read = vi.fn(async () => caller);
  const pending = cache.find('hash', read);
  await cache.invalidate(caller.teamId);
  await pending;
  expect(await cache.find('hash', async () => null)).toBeNull();
  await cache.find('hash', read);
  redis.emit('close');
  await cache.find('hash', read);
  await cache.find('hash', read);
  expect(read).toHaveBeenCalledTimes(4);
});
