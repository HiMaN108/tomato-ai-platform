import { randomUUID } from 'node:crypto';
import { Injectable, type BeforeApplicationShutdown } from '@nestjs/common';
import { ApiKeysService } from '../api-keys/api-keys.service.js';
import type { ChatRequest } from '../gateway/chat.types.js';
import type { CallContext } from '../gateway/gateway.service.js';
import { answerHash, type Experiment } from './assignment.js';

type Send = (request: ChatRequest, context: CallContext) => Promise<unknown>;
const MAX_CONCURRENT = 3;

/** Bounded, best-effort sampling. Never queue message text in the database or delay a primary response. */
@Injectable()
export class ShadowService implements BeforeApplicationShutdown {
  private readonly running = new Set<Promise<void>>();
  private readonly stop = new AbortController();

  constructor(private readonly keys: ApiKeysService) {}

  schedule(experiment: Experiment, request: ChatRequest, parent: CallContext, text: string, send: Send): boolean {
    if (this.stop.signal.aborted || this.running.size >= MAX_CONCURRENT) return false;
    const expectedHash = answerHash(text);
    const task = new Promise<void>((resolve) => setImmediate(resolve)).then(async () => {
      if (this.stop.signal.aborted) return;
      const caller = await this.keys.workspaceCaller(parent.caller.teamId);
      if (caller.experiment?.id !== experiment.id || this.stop.signal.aborted) return;
      // Replay only already-rendered redacted text. A concurrent promotion cannot change the input.
      const copy: ChatRequest = { ...request, model: experiment.candidate, cache: false };
      delete copy.prompt;
      await send(copy, {
        requestId: randomUUID(), caller, startedAt: performance.now(), source: 'shadow', exactModel: true,
        chaos: new Set(), client: AbortSignal.any([this.stop.signal, AbortSignal.timeout(60_000)]),
        shadow: { experiment, variant: 'candidate', parentId: parent.requestId, expectedHash },
      });
    }).catch(() => {
      // Gateway failures get their own traces. Log no request bodies, tokens or provider errors.
      console.warn(JSON.stringify({ event: 'shadow_failed', parent: parent.requestId }));
    }).finally(() => this.running.delete(task));
    this.running.add(task);
    return true;
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.stop.abort();
    await Promise.allSettled(this.running);
  }
}
