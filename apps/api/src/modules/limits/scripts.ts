/**
 * Each reservation is "requestId:microInr:tokens" in a sorted set scored by its expiry.
 * Maintain totals alongside the set so admission only scans expired requests, even at high load.
 * Both keys expire together after the last request. Rebuild a missing total on rolling upgrades.
 */
const HOLDS = `
local function change(totals, entry, direction)
  local amount, tokens = string.match(entry, ':(%d+):(%d+)$')
  redis.call('HINCRBY', totals, 'inr', tonumber(amount) * direction)
  redis.call('HINCRBY', totals, 'tokens', tonumber(tokens) * direction)
end

local function remove(held, totals, entry)
  if redis.call('ZREM', held, entry) == 1 and redis.call('EXISTS', totals) == 1 then
    change(totals, entry, -1)
  end
end
`;

/**
 * KEYS  1 calls, 2 team spend, 3 team holds, 4 daily spend, 5 global holds, 6/7 hold totals
 * ARGV  1 request id, 2 rpm, 3 budget micro-INR or -1, 4 budget tokens or -1,
 *       5 reserved micro-INR, 6 reserved tokens, 7 daily cap micro-INR, 8 reservation life in ms
 * Returns [result, number]. A cold counter must be loaded before admission.
 */
export const ADMIT = `${HOLDS}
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

local function outstanding(held, totals)
  if redis.call('EXISTS', held) == 0 then
    redis.call('DEL', totals)
    return 0, 0
  end
  if redis.call('EXISTS', totals) == 0 then
    for _, entry in ipairs(redis.call('ZRANGE', held, 0, -1)) do change(totals, entry, 1) end
    redis.call('PEXPIRE', totals, ARGV[8])
  end
  for _, entry in ipairs(redis.call('ZRANGEBYSCORE', held, '-inf', now)) do remove(held, totals, entry) end
  local amounts = redis.call('HMGET', totals, 'inr', 'tokens')
  return tonumber(amounts[1]), tonumber(amounts[2])
end

local globalHeld = outstanding(KEYS[5], KEYS[7])
if tonumber(redis.call('GET', KEYS[4])) + globalHeld >= tonumber(ARGV[7]) then return {'daily_cap', 0} end
local heldInr, heldTokens = outstanding(KEYS[3], KEYS[6])
local spend = redis.call('HMGET', KEYS[2], 'inr', 'tokens')
if tonumber(ARGV[3]) >= 0 and tonumber(spend[1]) + heldInr >= tonumber(ARGV[3]) then return {'budget_inr', 0} end
if tonumber(ARGV[4]) >= 0 and tonumber(spend[2]) + heldTokens >= tonumber(ARGV[4]) then return {'budget_tokens', 0} end

local entry = ARGV[1] .. ':' .. ARGV[5] .. ':' .. ARGV[6]
local function reserve(held, totals)
  if redis.call('ZADD', held, now + ARGV[8], entry) == 1 then change(totals, entry, 1) end
  redis.call('PEXPIRE', held, ARGV[8])
  redis.call('PEXPIRE', totals, ARGV[8])
end

redis.call('ZADD', KEYS[1], now, ARGV[1])
redis.call('PEXPIRE', KEYS[1], 60000)
reserve(KEYS[3], KEYS[6])
reserve(KEYS[5], KEYS[7])
return {'ok', rpm - calls - 1}
`;

export const RELEASE = `${HOLDS}
remove(KEYS[1], KEYS[3], ARGV[1])
remove(KEYS[2], KEYS[4], ARGV[1])
return 1
`;

/**
 * Charge actual usage and write the ledger event atomically.
 * KEYS  1 team spend, 2 team holds, 3 daily spend, 4 stream, 5 global holds, 6/7 hold totals
 * ARGV  1 reservation, 2 micro-INR, 3 tokens, 4 event
 */
export const SETTLE = `${HOLDS}
remove(KEYS[2], KEYS[6], ARGV[1])
remove(KEYS[5], KEYS[7], ARGV[1])
if redis.call('EXISTS', KEYS[1]) == 1 then
  redis.call('HINCRBY', KEYS[1], 'inr', ARGV[2])
  redis.call('HINCRBY', KEYS[1], 'tokens', ARGV[3])
end
if redis.call('EXISTS', KEYS[3]) == 1 then redis.call('INCRBY', KEYS[3], ARGV[2]) end
redis.call('XADD', KEYS[4], '*', 'event', ARGV[4])
return 1
`;

/** Load spend from Postgres unless another request has just done so. */
export const LOAD = `
if redis.call('EXISTS', KEYS[1]) == 0 then
  redis.call('HSET', KEYS[1], 'inr', ARGV[1], 'tokens', ARGV[2])
  redis.call('EXPIRE', KEYS[1], 3456000)
end
redis.call('SET', KEYS[2], ARGV[3], 'NX', 'EX', 172800)
return 1
`;
