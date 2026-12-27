import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { istPeriod } from '../../common/ist.js';
import type { Usage } from '../gateway/chat.types.js';
import type { Model } from '../gateway/providers/catalogue.js';
import { costMicroInr, MICRO } from '../usage/pricing.js';
import type { UsageEntry } from '../usage/usage-entry.entity.js';
import { USAGE_STREAM } from '../usage/usage.consumer.js';
import { UsageService } from '../usage/usage.service.js';
import { budgetSpent, dailyCapReached, rateLimited } from './limit.error.js';
import { ADMIT, LOAD, RELEASE, SETTLE } from './scripts.js';

export const LIMITS_REDIS = Symbol('LIMITS_REDIS');
export const LIMITS_CONFIG = Symbol('LIMITS_CONFIG');

export interface LimitsConfig {
  usdInr: number;
  dailyCapInr: number;
}

export interface Limited {
  teamId: string;
  keyId: string;
  rpm: number;
  budgetInr: number | null;
  budgetTokens: number | null;
}

export interface Ticket {
  requestId: string;
  caller: Limited;
  reservation: string;
  remaining: number;
}

const RESERVATION_MS = 10 * 60_000;
const MINUTE = 60_000;
const MAX_REMEMBERED = 10_000;

const spendKey = (teamId: string) => `spend:${teamId}:${istPeriod().month}`;
const heldKey = (teamId: string) => `held:${teamId}`;
const globalHolds = (teamId: string) => ['held:all', `held-totals:${teamId}`, 'held-totals:all'] as const;
const dayKey = () => `spend:all:${istPeriod().day}`;
const micro = (inr: number | null) => (inr === null ? -1 : Math.round(inr * MICRO));

@Injectable()
export class LimitsService implements OnApplicationShutdown {
  /** Used only while Redis is down. Each copy of the gateway then counts by itself. */
  private readonly localCalls = new Map<string, number[]>();
  private readonly localHolds = new Map<string, { teamId: string; cost: number; tokens: number; until: number }>();
  /** Teams charged directly in Postgres while Redis was down, so Redis must read their spend again. */
  private readonly stale = new Set<string>();

  constructor(
    @Inject(LIMITS_REDIS) private readonly redis: Redis,
    @Inject(LIMITS_CONFIG) private readonly config: LimitsConfig,
    private readonly usage: UsageService,
  ) {}

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }

  /** Lets a request in and holds its estimated cost, or throws a LimitError. */
  async admit(requestId: string, caller: Limited, model: Model, estimate: Usage): Promise<Ticket> {
    const cost = costMicroInr(model, estimate, this.config.usdInr);
    const ticket = { requestId, caller, reservation: `${requestId}:${cost}:${estimate.total_tokens}` };
    let result: string;
    let number: number;
    try {
      if (this.stale.has(caller.teamId)) {
        await this.redis.del(spendKey(caller.teamId), dayKey());
        this.stale.delete(caller.teamId);
      }
      [result, number] = await this.tryAdmit(ticket, cost, estimate.total_tokens);
      if (result === 'cold') {
        await this.load(caller.teamId);
        [result, number] = await this.tryAdmit(ticket, cost, estimate.total_tokens);
      }
      // A rollover or eviction can race the cold load. Never admit without accounting.
      if (result === 'cold') throw new Error('Cold counters');
    } catch {
      return { ...ticket, remaining: await this.admitWithoutRedis(caller, requestId, cost, estimate.total_tokens) };
    }
    if (result === 'rpm') throw rateLimited(caller.rpm, number);
    if (result === 'budget_inr') throw budgetSpent('INR');
    if (result === 'budget_tokens') throw budgetSpent('token');
    if (result === 'daily_cap') throw dailyCapReached();
    return { ...ticket, remaining: number };
  }

  costInr(model: Model, usage: Usage): number {
    return costMicroInr(model, usage, this.config.usdInr) / MICRO;
  }

  /** Replaces the reservation with what the request really used. */
  async settle({ requestId, caller, reservation }: Ticket, model: Model & { provider: { name: string } }, usage: Usage, estimated: boolean, totalCostInr?: number): Promise<void> {
    // A classifier and a repair may have different prices from the model answering the user.
    const cost = totalCostInr === undefined ? costMicroInr(model, usage, this.config.usdInr) : Math.round(totalCostInr * MICRO);
    const entry: UsageEntry = {
      request_id: requestId,
      team_id: caller.teamId,
      key_id: caller.keyId,
      provider: model.provider.name,
      model: model.model,
      prompt_tokens: usage.prompt_tokens,
      completion_tokens: usage.completion_tokens,
      total_tokens: usage.total_tokens,
      cost_inr: cost / MICRO,
      usd_inr: this.config.usdInr,
      estimated,
      created_at: new Date().toISOString(),
    };
    try {
      await this.redis.eval(
        SETTLE, 7, spendKey(caller.teamId), heldKey(caller.teamId), dayKey(), USAGE_STREAM,
        ...globalHolds(caller.teamId), reservation, cost, usage.total_tokens, JSON.stringify(entry),
      );
    } catch {
      // If the script did run and only its reply was lost, the repeated request_id is ignored.
      await this.usage.record([entry]).catch(() => {
        console.error(JSON.stringify({ event: 'usage_lost', requestId }));
      });
      this.stale.add(caller.teamId);
    } finally {
      this.localHolds.delete(requestId);
    }
  }

  /** The request failed and cost nothing. */
  async release({ caller, reservation, requestId }: Ticket): Promise<void> {
    this.localHolds.delete(requestId);
    await this.redis.eval(RELEASE, 4, heldKey(caller.teamId), ...globalHolds(caller.teamId), reservation).catch(() => {}); // expires by itself
  }

  private tryAdmit({ requestId, caller }: Omit<Ticket, 'remaining'>, cost: number, tokens: number): Promise<[string, number]> {
    return this.redis.eval(
      ADMIT, 7,
      `calls:${caller.keyId}`, spendKey(caller.teamId), heldKey(caller.teamId), dayKey(), ...globalHolds(caller.teamId),
      requestId, caller.rpm, micro(caller.budgetInr), caller.budgetTokens ?? -1,
      cost, tokens, micro(this.config.dailyCapInr), RESERVATION_MS,
    ) as Promise<[string, number]>;
  }

  private async load(teamId: string): Promise<void> {
    const [team, today] = await Promise.all([this.usage.monthOf(teamId), this.usage.todayInr()]);
    await this.redis.eval(LOAD, 2, spendKey(teamId), dayKey(), micro(team.spent_inr), team.spent_tokens, micro(today));
  }

  /** Redis is down. Budgets come from Postgres, and requests per minute from memory. */
  private async admitWithoutRedis({ keyId, teamId, rpm, budgetInr, budgetTokens }: Limited, id: string, cost: number, tokens: number): Promise<number> {
    const now = Date.now();
    const calls = (this.localCalls.get(keyId) ?? []).filter((at) => now - at < MINUTE);
    if (calls.length >= rpm) throw rateLimited(rpm, calls[calls.length - rpm] + MINUTE - now);
    if (this.localCalls.size >= MAX_REMEMBERED) this.localCalls.clear();
    this.localCalls.set(keyId, [...calls, now]);

    const [spend, today] = await Promise.all([this.usage.monthOf(teamId), this.usage.todayInr()]);
    let day = micro(today);
    let teamCost = micro(spend.spent_inr);
    let teamTokens = spend.spent_tokens;
    for (const [key, hold] of this.localHolds) {
      if (hold.until <= now) {
        this.localHolds.delete(key);
        continue;
      }
      day += hold.cost;
      if (teamId === hold.teamId) {
        teamCost += hold.cost;
        teamTokens += hold.tokens;
      }
    }
    if (day >= micro(this.config.dailyCapInr)) throw dailyCapReached();
    if (budgetInr !== null && teamCost >= micro(budgetInr)) throw budgetSpent('INR');
    if (budgetTokens !== null && teamTokens >= budgetTokens) throw budgetSpent('token');
    this.localHolds.set(id, { teamId, cost, tokens, until: now + RESERVATION_MS });
    return rpm - calls.length - 1;
  }
}
