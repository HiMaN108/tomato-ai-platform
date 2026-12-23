import { Injectable } from '@nestjs/common';
import { LimitsService, type Limited, type Ticket } from '../limits/limits.service.js';
import { estimateTokens, estimateUsage } from '../usage/pricing.js';
import type { ChatRequest, Chunk, Usage } from './chat.types.js';
import type { Target } from './providers/catalogue.js';
import { complete, openStream, ProviderError } from './providers/provider-client.js';
import type { Policy } from './routing/policy.js';
import { Router, type CallKind, type Outcome } from './routing/router.js';

export interface Caller extends Limited {
  policy: Policy;
}

export interface CallContext {
  requestId: string;
  caller: Caller;
  chaos: Set<string>;
  client: AbortSignal;
}

export type Answer<T> = Outcome<T> & { route: string; remaining: number };

@Injectable()
export class GatewayService {
  constructor(
    private readonly router: Router,
    private readonly limits: LimitsService,
  ) {}

  async complete(request: ChatRequest, context: CallContext) {
    const { answer, ticket } = await this.run('completion', request, context, (target) => complete(target, request, context.client));
    const { usage, choices } = answer.value;
    // Not awaited: the customer does not wait for our bookkeeping.
    void this.limits.settle(ticket, answer.target, usage ?? this.guessUsage(request, JSON.stringify(choices)), !usage);
    return answer;
  }

  async stream(request: ChatRequest, context: CallContext) {
    const { answer, ticket } = await this.run('stream', request, context, (target) => openStream(target, request, context.client));
    return { ...answer, value: this.watch(answer.target, answer.value, request, ticket) };
  }

  private async run<T>(kind: CallKind, request: ChatRequest, context: CallContext, send: (target: Target) => Promise<T>) {
    const { requestId, caller, chaos, client } = context;
    const route = this.router.resolve(request.model, caller.policy, kind);
    const ticket = await this.limits.admit(requestId, caller, route.candidates[0], estimateUsage(request));
    try {
      const outcome = await this.router.run({ route, kind, teamId: caller.teamId, chaos, client }, send);
      const answer: Answer<T> = { ...outcome, route: route.name, remaining: ticket.remaining };
      return { answer, ticket };
    } catch (error) {
      void this.limits.release(ticket);
      throw error;
    }
  }

  /** Passes a stream on, then charges for it, whether it finished, broke or the client left. */
  private async *watch(target: Target, chunks: AsyncGenerator<Chunk>, request: ChatRequest, ticket: Ticket): AsyncGenerator<Chunk> {
    let usage: Usage | undefined;
    let written = '';
    let finished = false;
    try {
      for await (const chunk of chunks) {
        usage = chunk.usage ?? usage; // Gemini repeats a running total, so the last one counts
        for (const { delta } of chunk.choices) written += (delta.content as string | null) ?? JSON.stringify(delta.tool_calls ?? '');
        yield chunk;
      }
      finished = true;
    } catch (error) {
      if (!(error instanceof ProviderError && error.reason === 'client_left')) this.router.streamBroke(target);
      throw error;
    } finally {
      // A count from an unfinished stream may be too low, so it is marked as estimated.
      void this.limits.settle(ticket, target, usage ?? this.guessUsage(request, written), !usage || !finished);
    }
  }

  private guessUsage(request: ChatRequest, written: string): Usage {
    const { prompt_tokens } = estimateUsage(request);
    const completion_tokens = estimateTokens(written);
    return { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens };
  }
}
