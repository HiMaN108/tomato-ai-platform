import { HttpException } from '@nestjs/common';

export type LimitCode = 'rate_limit_exceeded' | 'budget_exceeded' | 'daily_cap_reached';

export class LimitError extends HttpException {
  constructor(
    readonly code: LimitCode,
    message: string,
    readonly headers: Record<string, string>,
  ) {
    super(message, 429);
  }
}

export function rateLimited(rpm: number, waitMs: number): LimitError {
  const seconds = Math.max(1, Math.ceil(waitMs / 1000));
  return new LimitError('rate_limit_exceeded', `This key may send ${rpm} requests per minute. Try again in ${seconds} s.`, {
    'retry-after': String(seconds),
    'x-ratelimit-limit-requests': String(rpm),
    'x-ratelimit-remaining-requests': '0',
  });
}

// OpenAI's SDKs retry a 429 by themselves. This header stops them, because waiting a moment will not help.
const NO_RETRY = { 'x-should-retry': 'false' };

export const budgetSpent = (kind: 'INR' | 'token'): LimitError =>
  new LimitError('budget_exceeded', `This team has used its ${kind} budget for this month. Ask an admin to raise it.`, NO_RETRY);

export const dailyCapReached = (): LimitError =>
  new LimitError('daily_cap_reached', 'The platform has reached its spending cap for today. It resets at midnight IST.', NO_RETRY);
