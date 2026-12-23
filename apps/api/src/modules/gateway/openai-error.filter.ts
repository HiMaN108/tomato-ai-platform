import { Catch, type ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { LimitError } from '../limits/limit.error.js';
import { toOpenAiError } from './openai-error.js';

/** Everything under /v1 answers errors the way OpenAI does, so its SDKs understand them. */
@Catch()
export class OpenAiErrorFilter extends BaseExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    if (!http.getRequest<FastifyRequest>().url.startsWith('/v1/')) {
      super.catch(error, host);
      return;
    }
    const { status, message, type, code } = toOpenAiError(error);
    if (status === 500) console.error(error);
    const reply = http.getResponse<FastifyReply>();
    if (error instanceof LimitError) reply.headers(error.headers);
    void reply.status(status).send({ error: { message, type, param: null, code } });
  }
}
