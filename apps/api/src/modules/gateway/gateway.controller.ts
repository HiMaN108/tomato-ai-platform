import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { Body, Controller, Get, HttpCode, Post, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Public } from '../auth/auth.decorators.js';
import { ApiKeyGuard } from './api-key.guard.js';
import { parseChatRequest } from './chat-request.js';
import { GatewayService } from './gateway.service.js';
import { toSse } from './sse.js';

/** Team API keys protect these routes, not dashboard logins. */
@Public()
@UseGuards(ApiKeyGuard)
@Controller('v1')
export class GatewayController {
  constructor(private readonly gateway: GatewayService) {}

  @Post('chat/completions')
  @HttpCode(200)
  async chat(@Body() body: unknown, @Res() reply: FastifyReply) {
    const request = parseChatRequest(body);
    const requestId = randomUUID();
    const id = `chatcmpl-${requestId}`;

    // When the client leaves, stop the provider too, so we do not pay for an answer nobody reads.
    const client = new AbortController();
    reply.raw.once('close', () => client.abort());

    const headers = (provider: string, providerMs: number) => ({
      'x-tomato-request-id': requestId,
      'x-tomato-provider': provider,
      'x-tomato-overhead-ms': (reply.elapsedTime - providerMs).toFixed(1),
    });

    if (request.stream) {
      const { target, chunks, providerMs } = await this.gateway.stream(request, client.signal);
      const includeUsage = request.stream_options?.include_usage === true;
      return reply
        .headers(headers(target.provider.name, providerMs))
        .headers({ 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' })
        .send(Readable.from(toSse(chunks, { id, model: target.model, includeUsage })));
    }

    const { target, completion, providerMs } = await this.gateway.complete(request, client.signal);
    return reply.headers(headers(target.provider.name, providerMs)).send({
      id,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: target.model,
      ...completion,
    });
  }

  @Get('models')
  models(@Res() reply: FastifyReply) {
    const data = this.gateway.models.map(({ model, provider }) => ({ id: model, object: 'model', created: 0, owned_by: provider.name }));
    return reply.send({ object: 'list', data });
  }
}
