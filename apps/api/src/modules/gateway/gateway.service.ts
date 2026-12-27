import { answerHash, assign, type Assignment, type Experiment } from '../experiments/assignment.js';
import { ShadowService } from '../experiments/shadow.service.js';
import { PromptsService } from '../prompts/prompts.service.js';
import { cacheKey, type CachePolicy } from '../cache/cache-key.js';
import { CacheService } from '../cache/cache.service.js';
import { Injectable } from '@nestjs/common';
import { LimitsService, type Limited, type Ticket } from '../limits/limits.service.js';
import { TraceRecorder } from '../traces/trace.recorder.js';
import { estimateUsage } from '../usage/pricing.js';
import { Redactor } from '../guardrails/redact.js';
import { outputCheck, repairRequest, type OutputCheck } from '../guardrails/structured-output.js';
import { classificationRequest, keywordMatch } from '../guardrails/topics.js';
import type { ChatRequest, Chunk, Completion, Usage } from './chat.types.js';
import { GatewayError } from './openai-error.js';
import { complete, openStream, ProviderError } from './providers/provider-client.js';
import { RequestCharge } from './request-charge.js';
import { RequestTrace } from './request-trace.js';
import type { Policy, Route } from './routing/policy.js';
import { Router, type CallKind, type Outcome } from './routing/router.js';

export interface Caller extends Limited, CachePolicy {
  policy: Policy;
  experiment?: Experiment | null;
  blockedTopics: string[];
}

export interface CallContext {
  requestId: string;
  /** On the performance.now() clock. */
  startedAt: number;
  caller: Caller;
  chaos: Set<string>;
  client: AbortSignal;
  /** Evaluation runs must measure the requested model, never a substitute. */
  exactModel?: boolean;
  shadow?: Assignment;
  source?: 'api' | 'evaluation' | 'playground' | 'agent' | 'shadow';
}

export type Answer<T> = Outcome<T> & {
  route: string;
  remaining: number;
  cache: 'hit' | 'miss' | 'bypass';
  costInr: number;
};

interface Run {
  request: ChatRequest;
  route: Route;
  context: CallContext;
  trace: RequestTrace;
  check?: OutputCheck;
  assignment?: Assignment;
  pii: boolean;
  ticket: Ticket;
  charge: RequestCharge;
  providerMs: number;
  fallback: boolean;
  cache: Answer<unknown>['cache'];
  /** Set after a miss. Stores the answer for the next similar question, unless it should not be reused. */
  remember?: (content: string, finish: string | null, outcome: Pick<Outcome<unknown>, 'target' | 'fallback'>) => void;
}

const blocked = () => new GatewayError(400, 'content_policy_violation', 'This request concerns a topic blocked by your team.');

@Injectable()
export class GatewayService {
  constructor(
    private readonly router: Router,
    private readonly limits: LimitsService,
    private readonly traces: TraceRecorder,
    private readonly cache: CacheService,
    private readonly prompts: PromptsService,
    private readonly shadow: ShadowService,
  ) {}

  complete(request: ChatRequest, context: CallContext): Promise<Answer<Completion>> {
    return this.run('completion', request, context, (run) => this.buffered(run));
  }

  stream(request: ChatRequest, context: CallContext): Promise<Answer<AsyncGenerator<Chunk>>> {
    return this.run('stream', request, context, async (run) => {
      // Schema-constrained output must be validated before any bytes can reach the client.
      if (run.check) {
        const answer = await this.buffered(run);
        return { ...answer, value: asChunks(answer.value) };
      }
      const cached = await this.cached(run);
      if (cached) return { ...cached, value: asChunks(cached.value) };
      const outcome = await this.router.run(this.call(run, run.route, 'stream'), (target) => openStream(target, run.request, context.client));
      const answer = this.answer(run, outcome);
      return { ...answer, value: this.watch(answer.value, run, answer) };
    });
  }

  private async run<T>(kind: CallKind, input: ChatRequest, context: CallContext, execute: (run: Run) => Promise<Answer<T>>) {
    const { requestId, caller } = context;
    const trace = new RequestTrace(context, kind === 'stream');
    let charge: RequestCharge | undefined;
    try {
      const redactor = new Redactor();
      if (input.prompt !== undefined) {
        const resolved = await this.prompts.resolve(caller.teamId, input);
        trace.prompt = resolved.prompt;
        input = resolved;
      }
      const request = redactor.request(input);
      const check = outputCheck(request);
      let route = this.router.resolve(request.model, caller.policy, check ? 'completion' : kind);
      if (context.exactModel) {
        route.candidates = route.candidates.filter((target) => target.model === request.model);
        if (!route.candidates.length) throw new GatewayError(400, 'model_unavailable', 'The selected model is unavailable.');
      }
      const assignment = kind === 'completion' ? assign(context, request, redactor.found, route) : undefined;
      if (assignment?.variant === 'candidate') route = this.router.resolve(assignment.experiment.candidate, caller.policy, kind);
      trace.routed(route.name);
      const ticket = await this.limits.admit(requestId, caller, route.candidates[0], estimateUsage(request));
      charge = new RequestCharge(this.limits, ticket, trace);
      const run: Run = { request, route, trace, check, context, assignment, pii: redactor.found, ticket, charge, providerMs: 0, fallback: false, cache: 'bypass' };
      if (caller.blockedTopics.length) await this.enforceTopics(run, caller.blockedTopics);
      if (assignment?.experiment.mode === 'split') trace.assignment = assignment;
      trace.stage('answer');
      return await execute(run);
    } catch (error) {
      charge?.settle();
      this.traces.record(Object.assign(trace.fail(error), charge?.usage, { cost_inr: charge?.costInr ?? 0 }));
      throw error;
    }
  }

  private call({ context, trace }: Run, route: Route, kind: CallKind) {
    return { route, kind, teamId: context.caller.teamId, chaos: context.chaos, client: context.client, onAttempt: trace.attempted };
  }

  private async enforceTopics(run: Run, topics: string[]): Promise<void> {
    if (keywordMatch(run.request, topics)) throw blocked();
    run.trace.stage('classify');
    const scrub = new Redactor();
    const classification = classificationRequest(run.request, topics.map((topic) => scrub.text(topic)));
    let verdict: unknown;
    try {
      const result = await this.generate(run, classification, this.router.resolve('cheapest', 'cheapest', 'completion'));
      verdict = result.value.choices[0]?.message.content;
      run.providerMs += result.providerMs;
    } catch (error) {
      if (!(error instanceof ProviderError) || error.reason === 'client_left') throw error;
    }
    const decision = typeof verdict === 'string' ? verdict.trim().toUpperCase() : '';
    if (decision === 'BLOCK') throw blocked();
    if (decision !== 'ALLOW') throw new GatewayError(503, 'policy_unavailable', 'The topic check is unavailable. Try again shortly.');
  }

  private async generate(run: Run, request: ChatRequest, route: Route) {
    const result = await this.router.run(this.call(run, route, 'completion'), (target) => complete(target, request, run.context.client));
    const { value, target } = result;
    run.charge.add(target, request, value.usage, value.usage ? '' : JSON.stringify(value.choices));
    return result;
  }

  /** Answers from this team's cache, or returns nothing and prepares to remember the new answer. */
  private async cached(run: Run): Promise<Answer<Completion> | undefined> {
    const target = run.route.candidates[0];
    const { context } = run;
    const caller = context.caller;
    const key = run.assignment?.experiment.mode !== 'split' && !run.pii && !context.exactModel && !context.chaos.size && caller.cacheEnabled &&
      cacheKey(run.request, run.route.name, target.model, caller.cacheEpoch);
    const lookup = key ? await this.cache.lookup(caller, key) : null;
    if (!lookup) return;
    if ('save' in lookup) {
      run.cache = 'miss';
      run.remember = (answer, finish_reason, { target: { model }, fallback }) => {
        // A caller who named a model, or wants the best, must not keep getting a substitute's answer.
        if (fallback && !['cheapest', 'fastest'].includes(run.route.name)) return;
        // The limit that cut an answer is part of the key, so the same request would be cut again.
        if (finish_reason === 'stop' || finish_reason === 'length') lookup.save({ answer, model, finish_reason });
      };
      return;
    }
    run.cache = 'hit';
    const value: Completion = {
      choices: [{ index: 0, message: { role: 'assistant', content: lookup.hit.answer }, finish_reason: lookup.hit.finish_reason }],
      usage: run.charge.usage,
    };
    const author = run.route.candidates.find(({ model }) => model === lookup.hit.model) ?? target;
    const answer = this.answer(run, { target: author, value, providerMs: 0, fallback: false });
    this.finish(run, 'ok');
    return answer;
  }

  private async buffered(run: Run): Promise<Answer<Completion>> {
    const cached = await this.cached(run);
    if (cached) return cached;
    const request = { ...run.request, stream: false };
    const { context } = run;
    let outcome = await this.generate(run, request, run.route);
    if (run.check && !run.check(outcome.value)) {
      run.trace.stage('repair');
      run.providerMs += outcome.providerMs;
      run.fallback = outcome.fallback;
      outcome = await this.generate(run, repairRequest(request), run.route);
      if (!run.check(outcome.value)) {
        run.trace.answered(outcome);
        throw new GatewayError(502, 'invalid_model_output', 'The model did not return valid structured output after one repair.');
      }
    }
    const answer = this.answer(run, outcome);
    answer.value.usage = { ...answer.value.usage, ...run.charge.usage };
    const choice = answer.value.choices[0];
    const { content } = choice.message;
    if (typeof content === 'string' && choice.finish_reason === 'stop' && !choice.message.refusal && !choice.message.tool_calls) {
      if (context.shadow) run.trace.agrees = context.shadow.expectedHash === answerHash(content);
      const sample = run.assignment;
      if (sample?.experiment.mode === 'shadow' && !answer.fallback &&
          this.shadow.schedule(sample.experiment, request, context, content, (copy, child) => this.complete(copy, child))) {
        run.trace.assignment = sample;
      }
    }
    this.finish(run, 'ok');
    if (typeof content === 'string' && !choice.message.tool_calls && !choice.message.refusal) {
      run.remember?.(content, choice.finish_reason, answer);
    }
    return answer;
  }

  private answer<T>(run: Run, outcome: Outcome<T>): Answer<T> {
    const result = {
      ...outcome, providerMs: run.providerMs + outcome.providerMs,
      fallback: run.fallback || outcome.fallback, route: run.route.name, remaining: run.ticket.remaining,
      cache: run.cache, costInr: run.charge.costInr,
    };
    run.trace.cache = run.cache;
    run.trace.answered(result);
    return result;
  }

  /** Charge even when a stream broke or the client hung up. */
  private async *watch(chunks: AsyncGenerator<Chunk>, run: Run, answer: Answer<unknown>): AsyncGenerator<Chunk> {
    let usage: Usage | undefined;
    let text = '';
    let tools = '';
    let finish: string | null = null;
    let outcome: 'ok' | 'failed' | 'client_left' = 'client_left';
    try {
      for await (const chunk of chunks) {
        usage = chunk.usage ?? usage;
        for (const { delta, finish_reason } of chunk.choices) {
          if (typeof delta.content === 'string') text += delta.content;
          // A refusal or a tool call is not an answer that another question can reuse.
          if (delta.tool_calls || delta.refusal) tools += JSON.stringify(delta.tool_calls ?? delta.refusal);
          finish = finish_reason ?? finish;
        }
        if (chunk.choices.length > 0) yield { choices: chunk.choices };
      }
      outcome = 'ok';
    } catch (error) {
      if (!(error instanceof ProviderError && error.reason === 'client_left')) {
        outcome = 'failed';
        this.router.streamBroke(answer.target);
      }
      throw error;
    } finally {
      run.charge.add(answer.target, run.request, usage, text + tools, outcome !== 'ok');
      this.finish(run, outcome);
    }
    if (!tools) run.remember?.(text, finish, answer);
    yield { choices: [], usage: { ...usage, ...run.charge.usage } };
  }

  private finish(run: Run, outcome: 'ok' | 'failed' | 'client_left'): void {
    run.charge.settle();
    this.traces.record(run.trace.finish(outcome, run.charge.usage, run.charge.costInr));
  }
}

async function* asChunks({ choices, usage }: Completion): AsyncGenerator<Chunk> {
  yield { choices: choices.map(({ index, message }) => ({ index, delta: message, finish_reason: null })) };
  yield { choices: choices.map(({ index, finish_reason }) => ({ index, delta: {}, finish_reason })), usage };
}
