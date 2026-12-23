import { Catch, HttpException, type ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { LimitError } from '../limits/limit.error.js';
import { ProviderError } from './providers/provider-client.js';

const CODES: Record<number, [type: string, code: string]> = {
  400: ['invalid_request_error', 'invalid_request'],
  401: ['authentication_error', 'invalid_api_key'],
  404: ['invalid_request_error', 'not_found'],
  413: ['invalid_request_error', 'request_too_large'],
};

/** Everything under /v1 answers errors the way OpenAI does, so its SDKs understand them. */
@Catch()
export class OpenAiErrorFilter extends BaseExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    if (!http.getRequest<FastifyRequest>().url.startsWith('/v1/')) {
      super.catch(error, host);
      return;
    }
    const { status, message, type, code } = describe(error);
    if (error instanceof LimitError) http.getResponse<FastifyReply>().headers(error.headers);
    void http.getResponse<FastifyReply>().status(status).send({ error: { message, type, param: null, code } });
  }
}

function describe(error: unknown): { status: number; message: string; type: string; code: string } {
  if (error instanceof ProviderError) {
    if (error.status === 400 || error.status === 422) {
      return { status: 400, message: error.message, type: 'invalid_request_error', code: 'invalid_request' };
    }
    // The provider's own message is kept back: it can describe our account.
    return { status: 503, message: 'No AI provider could answer. Try again shortly.', type: 'server_error', code: 'all_providers_failed' };
  }
  if (error instanceof LimitError) return { status: 429, message: error.message, type: 'rate_limit_error', code: error.code };
  // Fastify errors, such as malformed JSON, carry a statusCode.
  const status = error instanceof HttpException ? error.getStatus() : ((error as { statusCode?: number })?.statusCode ?? 500);
  if (status >= 500) {
    console.error(error);
    return { status: 500, message: 'Something went wrong in the gateway', type: 'server_error', code: 'internal_error' };
  }
  const [type, code] = CODES[status] ?? CODES[400];
  return { status, message: (error as Error).message, type, code };
}
