import { reasonFor, validCall, type Order } from './refunds.service.js';

it('rejects unapproved tool choices, amounts and scope changes', () => {
  const call = (args: object, name = 'issue_refund') => ({ type: 'function', id: 'call', function: { name, arguments: JSON.stringify(args) } });
  const order = { order_id: 'TMT-1042' };
  const valid = (input: ReturnType<typeof call>) => validCall(input, 'issue_refund', order.order_id);
  expect(valid(call(order))).toBe(true);
  expect(valid(call({ ...order, amount: 100 }))).toBe(false);
  expect(valid(call({ order_id: 'TMT-1043' }))).toBe(false);
  expect(valid(call(order, 'other_tool'))).toBe(false);
  expect(valid(call({ ...order, team: 'someone else' }))).toBe(false);
});

it('separates late, in-transit and previously refunded orders', () => {
  const order = { status: 'delivered', age_hours: 24 } as Order;
  expect(reasonFor(order)).toContain('qualifies');
  expect(reasonFor({ ...order, age_hours: 25 })).toContain('closed');
  expect(reasonFor({ ...order, status: 'in_transit' })).toContain('not been delivered');
  expect(reasonFor({ ...order, refunded: true })).toContain('No further');
});
