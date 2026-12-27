import { sha256 } from '../../common/crypto.js';
import type { ChatRequest } from '../gateway/chat.types.js';
import type { CallContext } from '../gateway/gateway.service.js';
import type { Route } from '../gateway/routing/policy.js';

export interface Experiment {
  id: string;
  mode: 'shadow' | 'split';
  candidate: string;
  sample_percent: number;
  expires_at: string;
}

export type Assignment = {
  experiment: Experiment;
  variant: 'control' | 'candidate';
  parentId?: string;
  expectedHash?: string;
};

/** A fresh gateway UUID is independent of the caller. The sample unit is a request. */
export function assign(context: CallContext, request: ChatRequest, pii: boolean, route: Route): Assignment | undefined {
  const experiment = context.caller.experiment;
  if (!experiment || Date.parse(experiment.expires_at) <= Date.now() || pii || context.chaos.size ||
      context.exactModel || !['api', 'playground'].includes(context.source ?? 'api') || request.model !== 'auto' ||
      request.stream || request.tools || request.tool_choice || request.response_format || request.messages.length > 2 ||
      request.messages.at(-1)?.role !== 'user' || (request.messages.length === 2 && !['system', 'developer'].includes(request.messages[0].role)) ||
      request.messages.some((m) => typeof m.content !== 'string' || m.content.length > 8192 ||
        Object.keys(m).some((field) => field !== 'role' && field !== 'content')) ||
      route.candidates[0]?.model === experiment.candidate || !route.candidates.some((t) => t.model === experiment.candidate)) return;
  const sampled = Number.parseInt(context.requestId.slice(0, 8), 16) / 2 ** 32 < experiment.sample_percent / 100;
  if (experiment.mode === 'shadow' && !sampled) return;
  return { experiment, variant: experiment.mode === 'split' && sampled ? 'candidate' : 'control' };
}

/** Only the comparison boolean goes in a trace. Never persist text or digests. */
export const answerHash = (text: string) => sha256(text.normalize('NFC').trim().replace(/\s+/gu, ' '));
