import { Injectable } from '@nestjs/common';
import type { ChatRequest, Chunk } from './chat.types.js';
import type { Target } from './providers/catalogue.js';
import { complete, openStream, ProviderError } from './providers/provider-client.js';
import type { Policy } from './routing/policy.js';
import { Router } from './routing/router.js';

export interface Caller {
  teamId: string;
  keyId: string;
  policy: Policy;
}

@Injectable()
export class GatewayService {
  constructor(private readonly router: Router) {}

  async complete(request: ChatRequest, caller: Caller, chaos: Set<string>, client: AbortSignal) {
    const route = this.router.resolve(request.model, caller.policy, 'completion');
    const outcome = await this.router.run({ route, kind: 'completion', teamId: caller.teamId, chaos, client }, (target) =>
      complete(target, request, client),
    );
    return { ...outcome, route: route.name };
  }

  async stream(request: ChatRequest, caller: Caller, chaos: Set<string>, client: AbortSignal) {
    const route = this.router.resolve(request.model, caller.policy, 'stream');
    const outcome = await this.router.run({ route, kind: 'stream', teamId: caller.teamId, chaos, client }, (target) =>
      openStream(target, request, client),
    );
    return { ...outcome, route: route.name, value: this.watch(outcome.target, outcome.value) };
  }

  private async *watch(target: Target, chunks: AsyncGenerator<Chunk>): AsyncGenerator<Chunk> {
    try {
      yield* chunks;
    } catch (error) {
      if (!(error instanceof ProviderError && error.reason === 'client_left')) this.router.streamBroke(target);
      throw error;
    }
  }
}
