import { cacheKey, criticalWords } from './cache-key.js';
import type { ChatRequest } from '../gateway/chat.types.js';

const request: ChatRequest = { model: 'auto', messages: [{ role: 'user', content: 'What is the capital of France?' }], temperature: 0 };
const key = (change: Partial<ChatRequest> = {}, epoch = '1') => cacheKey({ ...request, ...change }, 'cheapest', 'model1', epoch);

it('bypasses unsafe traffic and scopes parameters, system instructions and policy changes', () => {
  for (const change of [{ tools: [] }, { temperature: 0.2 }, { response_format: {} }, { cache: false },
    { messages: [...request.messages, ...request.messages] },
    ...['Is it open today?', 'What is the latest version?', 'My password is hunter2', 'See https://example.com', 'आज क्या है?']
      .map((content) => ({ messages: [{ role: 'user', content }] })),
  ]) expect(key(change), JSON.stringify(change)).toBeNull();
  for (const newKey of [key({ max_tokens: 10 }), key({}, '2'), key({ messages: [{ role: 'system', content: 'use French' }, ...request.messages] })]) {
    expect(newKey?.scope).not.toEqual(key()?.scope);
  }
});

it('shares answers between streamed and complete requests, and works without a temperature', () => {
  expect(key({ stream: true, stream_options: { include_usage: true } })).toEqual(key());
  expect(key({ temperature: undefined })).not.toBeNull();
});

it('preserves meaning-changing distinctions even for a very close embedding', () => {
  for (const [a,b] of [
    ['Is it safe?', 'Is it unsafe?'], ['7 days', '70 days'], ['USD 9', 'INR 9'], ['allowed', 'not allowed'],
    ['Which city is the capital of Austria?', 'Which city is the capital of Australia?'],
    ['fly from Goa to Agra', 'fly from Agra to Goa'], ['-4', '4'], ['12/02', '02/12'],
    ['TMT-123', 'TMT-124'], ['today', 'yesterday'], ['कल', 'आज'],
    ['How can I get a refund?', 'Can I get a refund?'], ['How do I cancel an order?', 'Where do I cancel an order?'],
    ['How do I cancel a subscription?', 'How do I cancel my subscription?'], ['How is RAM used?', 'How is ram used?'],
    ['What is the refund policy?', 'What is the return policy?'], ['What is 5²?', 'What is 52?'], ['What is 5!', 'What is 5?'],
    ['Why do dogs bite people?', 'Why do people bite dogs?'], ['Does stress cause pain?', 'Does pain cause stress?'],
    ['What is 20% of 50?', 'What is 50% of 20?'], ['What can you do?', 'What can I do?'],
    ['Can I pay with a card?', "Can't I pay with a card?"], ['Is a refund allowed before 7 days?', 'Is a refund allowed after 7 days?'],
    ['What is the population of India?', 'What will the population of India be?'], ['What is a turkey?', 'What is Turkey?'],
    ['What is the news policy?', 'What is the new policy?'], ['Who won the match?', 'Who lost the match?'],
    ['What is the largest planet?', 'What is the smallest planet?'], ['How do vaccines work?', 'Do vaccines work?'],
    ['How do I open an account?', 'How do I close an account?'], ['Is coffee good with milk?', 'Is coffee good without milk?'],
    ['What is the best laptop under 1000?', 'What is the best laptop under 3000?'], ['Who is the author of Emma?', 'Who is the author of Dune?'],
    ['How long does delivery take?', 'How much does delivery cost?'], ['What is Java?', 'What is JavaScript?'],
    ['What does the capital of France mean?', 'What is the capital of French Guiana?'],
    ['What is node.js?', 'What is node?'], ['How do I reset my password?', 'How do I reset your password?'],
    ['Tell me a joke', 'What is a joke?'], ['Describe a sunset', 'What is a sunset?'],
    ['Is milk bad for cats?', 'Is cat milk bad?'], ['Is chocolate safe for dogs?', 'Is dog chocolate safe?'],
    ['Is the lake full of fish?', 'Is the fish lake full?'], ['Is it legal to park here?', 'Is it illegal to park here?'],
    ['Should I buy or rent?', 'Should I rent or buy?'], ['What is the best food for dogs?', 'What is the best food for cats?'],
    ['How do I turn on dark mode?', 'How do I turn off dark mode?'], ['Who is the author of Emma?', 'Who is Emma?'],
    ['When did India win?', 'When will India win?'], ['What is ₹500 in dollars?', 'What is $500 in rupees?'],
    ['Do cats eat more than dogs?', 'Do dogs eat more than cats?'], ['What is the cost of A or B?', 'What is the cost of A and B?'],
  ]) expect(criticalWords(a)).not.toBe(criticalWords(b));
});

it('allows close wording changes to be assessed by MiniLM', () => {
  for (const [a, b] of [
    ["What's the capital city of France?", 'What is the capital of France?'],
    ['Which city is the capital of France?', "Tell me France's capital."],
    ['How do I reset a device?', 'How can I reset a device?'],
    ['How do I reset my password?', 'What are the steps to reset my password?'],
    ['How do I cancel my order?', 'How to cancel my order?'],
    ['What is your refund policy?', 'Tell me about your refund policy'],
    ['What is the refund policy?', 'What is the policy for refunds?'],
    ['How long does delivery take?', 'How long will delivery take?'],
    ['What is the largest planet?', 'Which planet is the largest?'],
    ['How do vaccines work?', 'Explain how vaccines work'],
    ['Who wrote Hamlet?', 'Who is the author of Hamlet?'],
    ['Which foods are safe for dogs?', 'What foods are safe for dogs?'],
    ['What is photosynthesis?', 'Could you please explain photosynthesis?'],
    ['Tell me what the capital of France is', 'What is the capital of France?'],
    ['How do I get a refund?', 'How can I get my money back?'],
  ]) expect(criticalWords(a), a).toBe(criticalWords(b));
});
