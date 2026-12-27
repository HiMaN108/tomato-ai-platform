import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Public } from '../auth/auth.decorators.js';
import { ApiKeyGuard, type GatewayRequest } from './api-key.guard.js';
import { parseChatRequest } from './chat-request.js';
import { GatewayService, type Answer } from './gateway.service.js';
import { parseChaos } from './routing/chaos.js';
import { Router } from './routing/router.js';
import { toSse } from './sse.js';

/** Team API keys protect these routes, not dashboard logins. */
@Public()
@UseGuards(ApiKeyGuard)
@Controller('v1')
export class GatewayController {
  constructor(
    private readonly gateway: GatewayService,
    private readonly router: Router,
  ) {}

  @Post('chat/completions')
  @HttpCode(200)
  async chat(@Body() body: unknown, @Req() { caller, headers: sent }: GatewayRequest, @Res() reply: FastifyReply) {
    const request = parseChatRequest(body);
    const chaos = parseChaos(sent['x-tomato-chaos'], this.router.providers);
    const requestId = randomUUID();
    const id = `chatcmpl-${requestId}`;
    reply.header('x-tomato-request-id', requestId);

    // When the client leaves, stop the provider too, so we do not pay for an answer nobody reads.
    const client = new AbortController();
    reply.raw.once('close', () => client.abort());

    const context = { requestId, startedAt: performance.now() - reply.elapsedTime, caller, chaos, client: client.signal };
    const headers = ({ target, fallback, providerMs, route, remaining, cache }: Answer<unknown>) => ({
      'x-tomato-request-id': requestId,
      'x-tomato-route': route,
      'x-tomato-provider': cache === 'hit' ? 'cache' : target.provider.name,
      'x-tomato-cache': cache,
      'x-tomato-fallback': String(fallback),
      'x-ratelimit-limit-requests': String(caller.rpm),
      'x-ratelimit-remaining-requests': String(remaining),
      'x-tomato-overhead-ms': Math.max(0, reply.elapsedTime - providerMs).toFixed(1),
    });

    if (request.stream) {
      const outcome = await this.gateway.stream(request, context);
      const includeUsage = request.stream_options?.include_usage === true;
      return reply
        .headers(headers(outcome))
        .headers({ 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' })
        .send(Readable.from(toSse(outcome.value, { id, model: outcome.target.model, includeUsage })));
    }

    const outcome = await this.gateway.complete(request, context);
    return reply.headers(headers(outcome)).send({
      id,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: outcome.target.model,
      ...outcome.value,
    });
  }

  @Get('models')
  models(@Res() reply: FastifyReply) {
    const data = this.router.targets.map(({ model, provider }) => ({ id: model, object: 'model', created: 0, owned_by: provider.name }));
    return reply.send({ object: 'list', data });
  }
}
