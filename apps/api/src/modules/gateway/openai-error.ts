import { HttpException } from '@nestjs/common';
import { LimitError } from '../limits/limit.error.js';
import { ProviderError } from './providers/provider-client.js';

export interface OpenAiError {
  status: number;
  message: string;
  type: string;
  code: string;
}

export class GatewayError extends HttpException {
  constructor(status: number, readonly code: string, message: string) {
    super(message, status);
  }
}

const CODES: Record<number, [type: string, code: string]> = {
  400: ['invalid_request_error', 'invalid_request'],
  401: ['authentication_error', 'invalid_api_key'],
  404: ['invalid_request_error', 'not_found'],
  413: ['invalid_request_error', 'request_too_large'],
};

export function toOpenAiError(error: unknown): OpenAiError {
  if (error instanceof GatewayError) {
    return { status: error.getStatus(), message: error.message, type: error.getStatus() >= 500 ? 'server_error' : 'invalid_request_error', code: error.code };
  }
  if (error instanceof ProviderError) {
    if (error.status === 400 || error.status === 422) {
      return { status: 400, message: 'The selected model rejected the request. Check the messages, tools and model parameters.', type: 'invalid_request_error', code: 'invalid_request' };
    }
    // The provider's own message is kept back: it can describe our account.
    return { status: 503, message: 'No AI provider could answer. Try again shortly.', type: 'server_error', code: 'all_providers_failed' };
  }
  if (error instanceof LimitError) return { status: 429, message: error.message, type: 'rate_limit_error', code: error.code };
  // Fastify errors, such as malformed JSON, carry a statusCode.
  const status = error instanceof HttpException ? error.getStatus() : ((error as { statusCode?: number })?.statusCode ?? 500);
  if (status >= 500) return { status: 500, message: 'Something went wrong in the gateway', type: 'server_error', code: 'internal_error' };
  const [type, code] = CODES[status] ?? CODES[400];
  return { status, message: (error as Error).message, type, code };
}
