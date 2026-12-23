/**
 * Redis runs a script as one step, so two requests can never both take the last place.
 *
 * Reservations are kept in a sorted set as "id:microInr:tokens", scored by their expiry time.
 * If the gateway crashes, they expire on their own and the budget is free again.
 */

/**
 * KEYS  1 calls of this key, 2 team spend, 3 team reservations, 4 spend of all teams today
 * ARGV  1 request id, 2 rpm, 3 budget micro-INR or -1, 4 budget tokens or -1,
 *       5 reserved micro-INR, 6 reserved tokens, 7 daily cap micro-INR, 8 reservation life in ms
 * Returns [result, number]:
 *   ok + requests left | rpm + ms to wait | budget_inr | budget_tokens | daily_cap | cold (spend not loaded)
 */
export const ADMIT = `
local time = redis.call('TIME')
local now = time[1] * 1000 + math.floor(time[2] / 1000)
if redis.call('EXISTS', KEYS[2]) == 0 or redis.call('EXISTS', KEYS[4]) == 0 then return {'cold', 0} end

local rpm = tonumber(ARGV[2])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - 60000)
local calls = redis.call('ZCARD', KEYS[1])
if calls >= rpm then
  local blocking = redis.call('ZRANGE', KEYS[1], calls - rpm, calls - rpm, 'WITHSCORES')
  return {'rpm', blocking[2] + 60000 - now}
end

if tonumber(redis.call('GET', KEYS[4])) >= tonumber(ARGV[7]) then return {'daily_cap', 0} end

redis.call('ZREMRANGEBYSCORE', KEYS[3], '-inf', now)
local spend = redis.call('HMGET', KEYS[2], 'inr', 'tokens')
local inr, tokens = tonumber(spend[1]), tonumber(spend[2])
for _, held in ipairs(redis.call('ZRANGE', KEYS[3], 0, -1)) do
  local heldInr, heldTokens = string.match(held, ':(%d+):(%d+)$')
  inr = inr + tonumber(heldInr)
  tokens = tokens + tonumber(heldTokens)
end
if tonumber(ARGV[3]) >= 0 and inr >= tonumber(ARGV[3]) then return {'budget_inr', 0} end
if tonumber(ARGV[4]) >= 0 and tokens >= tonumber(ARGV[4]) then return {'budget_tokens', 0} end

redis.call('ZADD', KEYS[1], now, ARGV[1])
redis.call('PEXPIRE', KEYS[1], 60000)
redis.call('ZADD', KEYS[3], now + ARGV[8], ARGV[1] .. ':' .. ARGV[5] .. ':' .. ARGV[6])
redis.call('PEXPIRE', KEYS[3], ARGV[8])
return {'ok', rpm - calls - 1}
`;

/**
 * Charges the real usage and writes the ledger event together, so the two cannot disagree.
 * KEYS  1 team spend, 2 team reservations, 3 spend of all teams today, 4 usage stream
 * ARGV  1 reservation, 2 micro-INR, 3 tokens, 4 event
 */
export const SETTLE = `
redis.call('ZREM', KEYS[2], ARGV[1])
if redis.call('EXISTS', KEYS[1]) == 1 then
  redis.call('HINCRBY', KEYS[1], 'inr', ARGV[2])
  redis.call('HINCRBY', KEYS[1], 'tokens', ARGV[3])
end
if redis.call('EXISTS', KEYS[3]) == 1 then redis.call('INCRBY', KEYS[3], ARGV[2]) end
redis.call('XADD', KEYS[4], '*', 'event', ARGV[4])
return 1
`;

/** Puts spend from Postgres into Redis, unless another request has just done so. */
export const LOAD = `
if redis.call('EXISTS', KEYS[1]) == 0 then
  redis.call('HSET', KEYS[1], 'inr', ARGV[1], 'tokens', ARGV[2])
  redis.call('EXPIRE', KEYS[1], 3456000)
end
redis.call('SET', KEYS[2], ARGV[3], 'NX', 'EX', 172800)
return 1
`;
