import { randomUUID } from 'node:crypto';
import type { ChatRequest } from '../gateway/chat.types.js';
import type { CallContext, Caller } from '../gateway/gateway.service.js';
import { loadTargets } from '../gateway/providers/catalogue.js';
import { assign, answerHash, type Experiment } from './assignment.js';

const route = { name: 'cheapest', candidates: loadTargets({ GROQ_API_KEY: 'fixture' }) };
const experiment: Experiment = {
  id: randomUUID(), mode: 'split', sample_percent: 25, candidate: route.candidates[1].model,
  expires_at: new Date(Date.now() + 60_000).toISOString(),
};
const context: CallContext = {
  caller: { experiment } as Caller, chaos: new Set(), startedAt: 0, client: new AbortController().signal, requestId: '00000000',
};
const request: ChatRequest = { model: 'auto', messages: [{ role: 'user', content: 'Which language?' }] };

it('assigns a stable share to the challenger and leaves the control on the normal route', () => {
  expect(assign(context, request, false, route)?.variant).toBe('candidate');
  expect(assign({ ...context, requestId: '40000000' }, request, false, route)?.variant).toBe('control');
  expect(assign({ ...context, requestId: 'ffffffff' }, request, false, route)?.variant).toBe('control');
});

it('does not alter the primary route for shadow experiments', () => {
  const caller: Caller = { ...context.caller, experiment: { ...experiment, mode: 'shadow' } };
  expect(assign({ ...context, caller }, request, false, route)?.variant).toBe('control');
  expect(assign({ ...context, caller, requestId: 'ffffffff' }, request, false, route)).toBeUndefined();
});

it('excludes sensitive, non-interactive and model-specific requests', () => {
  expect(assign(context, request, true, route)).toBeUndefined();
  for (const change of [{ stream: true }, { model: 'fastest' }, { tools: [] }, { response_format: {} },
    { messages: [...request.messages, ...request.messages] }]) {
    expect(assign(context, { ...request, ...change }, false, route)).toBeUndefined();
  }
  for (const source of ['agent', 'evaluation', 'shadow'] as const) {
    expect(assign({ ...context, source }, request, false, route)).toBeUndefined();
  }
  expect(assign({ ...context, chaos: new Set(['groq']) }, request, false, route)).toBeUndefined();
  for (const change of [{ expires_at: new Date(0).toISOString() }, { candidate: route.candidates[0].model }, { candidate: 'absent' }]) {
    const caller = { ...context.caller, experiment: { ...experiment, ...change } };
    expect(assign({ ...context, caller }, request, false, route)).toBeUndefined();
  }
});

it('compares text conservatively while ignoring inconsequential spacing', () => {
  expect(answerHash('one  two ')).toBe(answerHash('one\ntwo'));
  expect(answerHash('one')).not.toBe(answerHash('ONE'));
});
