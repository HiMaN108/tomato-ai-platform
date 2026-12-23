import { Injectable } from '@nestjs/common';
import { LimitsService, type Limited, type Ticket } from '../limits/limits.service.js';
import { TraceRecorder } from '../traces/trace.recorder.js';
import { estimateTokens, estimateUsage } from '../usage/pricing.js';
import type { ChatRequest, Chunk, Usage } from './chat.types.js';
import type { Target } from './providers/catalogue.js';
import { complete, openStream, ProviderError } from './providers/provider-client.js';
import { RequestTrace } from './request-trace.js';
import type { Policy } from './routing/policy.js';
import { Router, type CallKind, type Outcome } from './routing/router.js';

export interface Caller extends Limited {
  policy: Policy;
}

export interface CallContext {
  requestId: string;
  /** On the performance.now() clock. */
  startedAt: number;
  caller: Caller;
  chaos: Set<string>;
  client: AbortSignal;
}

export type Answer<T> = Outcome<T> & { route: string; remaining: number };

/** What is needed to charge and record a request once it is over. */
interface Open {
  request: ChatRequest;
  target: Target;
  ticket: Ticket;
  trace: RequestTrace;
}

@Injectable()
export class GatewayService {
  constructor(
    private readonly router: Router,
    private readonly limits: LimitsService,
    private readonly traces: TraceRecorder,
  ) {}

  async complete(request: ChatRequest, context: CallContext) {
    const { answer, open } = await this.run('completion', request, context, (target) => complete(target, request, context.client));
    const { usage, choices } = answer.value;
    this.close(open, 'ok', usage, JSON.stringify(choices));
    return answer;
  }

  async stream(request: ChatRequest, context: CallContext) {
    const { answer, open } = await this.run('stream', request, context, (target) => openStream(target, request, context.client));
    return { ...answer, value: this.watch(answer.value, open) };
  }

  private async run<T>(kind: CallKind, request: ChatRequest, context: CallContext, send: (target: Target) => Promise<T>) {
    const { requestId, caller, chaos, client } = context;
    const trace = new RequestTrace(context, kind === 'stream');
    try {
      const route = this.router.resolve(request.model, caller.policy, kind);
      trace.routed(route.name);
      const ticket = await this.limits.admit(requestId, caller, route.candidates[0], estimateUsage(request));
      try {
        const outcome = await this.router.run({ route, kind, teamId: caller.teamId, chaos, client, onAttempt: trace.attempted }, send);
        trace.answered(outcome);
        const answer: Answer<T> = { ...outcome, route: route.name, remaining: ticket.remaining };
        const open: Open = { request, target: outcome.target, ticket, trace };
        return { answer, open };
      } catch (error) {
        void this.limits.release(ticket);
        throw error;
      }
    } catch (error) {
      this.traces.record(trace.fail(error));
      throw error;
    }
  }

  /** Passes a stream on, then charges for it, whether it finished, broke or the client left. */
  private async *watch(chunks: AsyncGenerator<Chunk>, open: Open): AsyncGenerator<Chunk> {
    let usage: Usage | undefined;
    let written = '';
    // When the client leaves, this generator is stopped from outside and only "finally" runs.
    let outcome: 'ok' | 'failed' | 'client_left' = 'client_left';
    try {
      for await (const chunk of chunks) {
        usage = chunk.usage ?? usage; // Gemini repeats a running total, so the last one counts
        for (const { delta } of chunk.choices) written += (delta.content as string | null) ?? JSON.stringify(delta.tool_calls ?? '');
        yield chunk;
      }
      outcome = 'ok';
    } catch (error) {
      if (!(error instanceof ProviderError && error.reason === 'client_left')) {
        outcome = 'failed';
        this.router.streamBroke(open.target);
      }
      throw error;
    } finally {
      this.close(open, outcome, usage, written);
    }
  }

  /** Charges and records a request. Not awaited: the customer does not wait for our bookkeeping. */
  private close({ request, target, ticket, trace }: Open, outcome: 'ok' | 'failed' | 'client_left', reported: Usage | undefined, written: string): void {
    const usage = reported ?? this.guessUsage(request, written);
    // A count from an unfinished stream may be too low, so it is marked as estimated.
    void this.limits.settle(ticket, target, usage, !reported || outcome !== 'ok');
    this.traces.record(trace.finish(outcome, usage, this.limits.costInr(target, usage)));
  }

  private guessUsage(request: ChatRequest, written: string): Usage {
    const { prompt_tokens } = estimateUsage(request);
    const completion_tokens = estimateTokens(written);
    return { prompt_tokens, completion_tokens, total_tokens: prompt_tokens + completion_tokens };
  }
}
