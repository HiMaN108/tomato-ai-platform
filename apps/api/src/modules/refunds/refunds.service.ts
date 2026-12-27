import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApiKeysService } from '../api-keys/api-keys.service.js';
import type { Message, ToolCall } from '../gateway/chat.types.js';
import { GatewayService } from '../gateway/gateway.service.js';
import { toOpenAiError } from '../gateway/openai-error.js';
import { Redactor } from '../guardrails/redact.js';
import type { ResolveDto } from './resolve.dto.js';

export interface Order {
  order_id: string; item: string; amount_inr: number; status: string; age_hours: number;
  refund_id: string | null; refunded: boolean; eligible: boolean;
}

export interface Step {
  request_id: string;
  model?: string;
  tool?: string;
  detail: string;
  cost_inr?: number;
}

// The model can select a tool. It cannot select a team, decide an amount or grant itself approval.
const tool = (name: string, description: string) => ({
  type: 'function', function: {
    name, description, parameters: {
      type: 'object', additionalProperties: false, required: ['order_id'],
      properties: { order_id: { type: 'string', description: 'The selected Tomato order ID' } },
    },
  },
});
const tools = [
  tool('get_order', 'Look up the selected order, refund eligibility and previous refunds. Call this first.'),
  tool('issue_refund', 'Record an eligible, approved full refund once, after get_order.'),
];

export function validCall(call: ToolCall, expected: string, orderId: string): boolean {
  if (!call.id || !call.function || call.function.name !== expected || call.type !== 'function') return false;
  try {
    const args = JSON.parse(call.function.arguments ?? '') as Record<string, unknown>;
    return Object.keys(args).length === 1 && args.order_id === orderId;
  } catch {
    return false;
  }
}

export function reasonFor(order: Order): string {
  if (order.refunded) return 'Refund recorded. No further refund can be issued for this order.';
  if (order.status !== 'delivered') return 'This order has not been delivered.';
  if (order.age_hours > 24) return 'The 24-hour refund window has closed.';
  return 'This order qualifies for a full refund.';
}

@Injectable()
export class RefundsService {
  constructor(private readonly db: DataSource, private readonly keys: ApiKeysService, private readonly gateway: GatewayService) {}

  orders(teamId: string, orderId?: string): Promise<Order[]> {
    return this.db.query(
      `SELECT o.order_id,o.item,o.amount_paise/100.0::float8 AS amount_inr,o.status,o.age_hours,
       r.id AS refund_id, r.id IS NOT NULL AS refunded,
       o.status='delivered' AND o.age_hours<=24 AND r.id IS NULL AS eligible
       FROM refund_demo.orders o LEFT JOIN refund_demo.refunds r ON o.order_id=r.order_id AND r.team_id=$1
       WHERE ($2::text IS NULL OR o.order_id=$2) ORDER BY o.order_id`, [teamId, orderId ?? null],
    );
  }

  private async lookup(teamId: string, orderId: string): Promise<Order> {
    const [order] = await this.orders(teamId, orderId);
    if (!order) throw new NotFoundException('No such demo order');
    return order;
  }

  private async refund(teamId: string, dto: ResolveDto, requestId: string): Promise<Order> {
    if (!dto.approve) throw new BadRequestException('Operator approval is required');
    // The unique (team, order) key covers concurrent calls and retries after a lost response.
    await this.db.query(
      `INSERT INTO refund_demo.refunds(team_id,order_id,amount_paise,reason,request_id)
       SELECT $1,order_id,amount_paise,$3,$4 FROM refund_demo.orders
       WHERE order_id=$2 AND status='delivered' AND age_hours<=24
       ON CONFLICT (team_id,order_id) DO NOTHING`, [teamId, dto.order_id, dto.reason, requestId],
    );
    return this.lookup(teamId, dto.order_id);
  }

  async resolve(teamId: string, dto: ResolveDto) {
    const orderId = dto.order_id;
    let order = await this.lookup(teamId, orderId);
    const steps: Step[] = [];
    const messages: Message[] = [
      { role: 'system', content: 'You resolve mock Tomato order refunds. First call get_order. Only call issue_refund if the operator approved and the lookup says eligible. Then write the reply to the customer in plain text, in at most three short sentences, without markdown. State only what the tool results say. If a refund is recorded, say it has been recorded. If the order is eligible but approval is pending, say only that it qualifies for a full refund and is waiting for approval. Never say that approval was refused. Do not mention when or how money arrives, and do not offer a replacement, credit, or any other help.' },
      { role: 'user', content: `Order ${orderId}. Problem: ${dto.reason}. Operator approval: ${dto.approve ? 'yes' : 'pending'}.` },
    ];
    const signal = AbortSignal.timeout(100_000);
    let error: string | undefined;
    let reply: string | undefined;
    for (let turn = 0; turn < 3; turn++) {
      const requestId = randomUUID();
      const expected = turn === 0 ? 'get_order' : turn === 1 && dto.approve && order.eligible ? 'issue_refund' : undefined;
      const step: Step = { request_id: requestId, detail: 'Gateway refused the request' };
      steps.push(step);
      try {
        const caller = await this.keys.workspaceCaller(teamId);
        const answer = await this.gateway.complete({
          model: 'auto', messages, temperature: 0, cache: false, max_tokens: 1024, tools,
          tool_choice: expected ? { type: 'function', function: { name: expected } } : 'none',
        }, { requestId, startedAt: performance.now(), caller, client: signal, source: 'agent', chaos: new Set() });
        step.model = answer.target.model;
        step.cost_inr = answer.costInr;
        const { message } = answer.value.choices[0];
        if (!expected && !message.tool_calls?.length && typeof message.content === 'string' && message.content.trim()) {
          reply = new Redactor().text(message.content);
          step.detail = 'Drafted the customer reply';
          break;
        }
        const call = message.tool_calls?.[0];
        if (!expected || message.tool_calls?.length !== 1 || !call || !validCall(call, expected, orderId)) {
          step.detail = 'Unexpected tool request refused';
          error = 'The model did not request a valid action. Check the order status below.';
          break;
        }
        step.tool = expected;
        order = expected === 'get_order' ? await this.lookup(teamId, orderId) : await this.refund(teamId, dto, requestId);
        step.detail = reasonFor(order);
        messages.push(message, {
          role: 'tool', tool_call_id: call.id,
          content: JSON.stringify({ ...order, refund_id: undefined, decision: step.detail }),
        });
      } catch (failure) {
        const { message, code } = toOpenAiError(failure);
        step.detail = code;
        error = message;
        // A committed refund survives a failed last model call. Report the actual order state.
        order = await this.lookup(teamId, orderId);
        break;
      }
    }
    return { order, decision: reasonFor(order), steps, reply, error };
  }
}
