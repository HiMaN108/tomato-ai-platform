import { HttpException, Catch, type ArgumentsHost } from '@nestjs/common';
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
      if (error instanceof HttpException) super.catch(error, host);
      else if ([400, 413, 415].includes((error as { statusCode?: number })?.statusCode ?? 0)) {
        const { statusCode } = error as { statusCode: number };
        void http.getResponse<FastifyReply>().status(statusCode).send({ statusCode, message: 'Invalid request body, size or content type' });
      } else {
        console.error(JSON.stringify({ event: 'request_failed' }));
        void http.getResponse<FastifyReply>().status(500).send({ statusCode: 500, message: 'Unable to process this request' });
      }
      return;
    }
    const { status, message, type, code } = toOpenAiError(error);
    if (status === 500) console.error(JSON.stringify({ event: 'gateway_error' }));
    const reply = http.getResponse<FastifyReply>();
    if (error instanceof LimitError) reply.headers(error.headers);
    void reply.status(status).send({ error: { message, type, param: null, code } });
  }
}
