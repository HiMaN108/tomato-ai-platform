import type { ChatRequest, Usage } from './chat.types.js';
import type { Target } from './providers/catalogue.js';
import type { RequestTrace } from './request-trace.js';
import type { LimitsService, Ticket } from '../limits/limits.service.js';
import { estimateTokens, estimateUsage, MICRO } from '../usage/pricing.js';

/** All billable calls for one incoming request share one reservation and one ledger entry. */
export class RequestCharge {
  readonly usage: Usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  private microInr = 0;
  private estimated = false;
  private last?: Target;

  constructor(
    private readonly limits: LimitsService,
    private readonly ticket: Ticket,
    private readonly trace: RequestTrace,
  ) {}

  get costInr(): number {
    return this.microInr / MICRO;
  }

  add(target: Target, request: ChatRequest, reported: Usage | null | undefined, written: string, partial = false): void {
    const usage = reported ?? guessUsage(request, written);
    this.last = target;
    const cost = this.limits.costInr(target, usage);
    this.microInr += Math.round(cost * MICRO);
    this.estimated ||= !reported || partial;
    this.usage.prompt_tokens += usage.prompt_tokens;
    this.usage.completion_tokens += usage.completion_tokens;
    this.usage.total_tokens += usage.total_tokens;
    this.trace.charged(usage.total_tokens, cost);
  }

  settle(): void {
    if (this.last) void this.limits.settle(this.ticket, this.last, this.usage, this.estimated, this.costInr);
    else void this.limits.release(this.ticket);
  }
}

function guessUsage(request: ChatRequest, written: string): Usage {
  const { prompt_tokens } = estimateUsage(request);
  const completion_tokens = estimateTokens(written);
  return { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens };
}
