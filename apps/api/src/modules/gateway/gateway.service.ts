import { Injectable } from '@nestjs/common';
import type { ChatRequest } from './chat.types.js';
import { loadTargets, type Target } from './providers/catalogue.js';
import { complete, openStream } from './providers/provider-client.js';

@Injectable()
export class GatewayService {
  private readonly targets = loadTargets(process.env);

  constructor() {
    if (this.targets.length === 0) throw new Error('Set at least one provider key, for example GROQ_API_KEY');
  }

  get providers(): string[] {
    return [...new Set(this.targets.map(({ provider }) => provider.name))];
  }

  get models(): Target[] {
    return this.targets;
  }

  /** A known model is used as asked. Any other name lets the gateway choose. */
  private route(model: string): Target {
    return this.targets.find((target) => target.model === model) ?? this.targets[0];
  }

  async complete(request: ChatRequest, client: AbortSignal) {
    const target = this.route(request.model);
    const startedAt = performance.now();
    const completion = await complete(target, request, client);
    return { target, completion, providerMs: performance.now() - startedAt };
  }

  async stream(request: ChatRequest, client: AbortSignal) {
    const target = this.route(request.model);
    const startedAt = performance.now();
    const chunks = await openStream(target, request, client);
    return { target, chunks, providerMs: performance.now() - startedAt };
  }
}
