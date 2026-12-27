// Run after npm run model:setup and an API build. Real local MiniLM, no upstream LLM.
import assert from 'node:assert/strict';
import { EmbeddingService } from '../../apps/api/dist/modules/cache/embedding.service.js';
import { cacheKey } from '../../apps/api/dist/modules/cache/cache-key.js';
import { Redactor } from '../../apps/api/dist/modules/guardrails/redact.js';

const positives = [
  ['What is the capital of France?', "What's the capital city of France?"],
  ['What is the capital of France?', 'Which city is the capital of France?'],
  ['What is the capital of France?', 'Tell me the capital of France.'],
  ['What is the capital of Australia?', 'What is the capital city of Australia?'],
  ['What is the boiling point of water?', 'What is water’s boiling point?'],
  ['What is the boiling point of water?', 'Tell me the boiling point of water.'],
  ['How can I get a refund?', 'How do I get a refund?'],
  ['What is the refund policy?', 'Can you explain the refund policy?'],
  ['What is photosynthesis?', 'What does photosynthesis mean?'],
  ['How can I cancel a subscription?', 'How do I cancel a subscription?'],
  ['Define machine learning.', 'What is machine learning?'],
  ['What is photosynthesis?', 'Can you explain photosynthesis?'],
  // Everyday wording, written after the rules to check that they generalise.
  ['How do I reset my password?', 'What are the steps to reset my password?'],
  ['What is your refund policy?', 'Tell me about your refund policy'],
  ['What is the refund policy?', 'What is the policy for refunds?'],
  ['How long does delivery take?', 'How long will delivery take?'],
  ['How do I cancel my order?', 'How to cancel my order?'],
  ['Who wrote Hamlet?', 'Who is the author of Hamlet?'],
  ['What is the largest planet?', 'Which planet is the largest?'],
  ['How do vaccines work?', 'Explain how vaccines work'],
  ['What payment methods do you accept?', 'Which payment methods are accepted?'],
  ['How many days are in a leap year?', 'How many days does a leap year have?'],
  ['What are the benefits of exercise?', 'What are the benefits of exercising?'],
  ['How do I get a refund?', 'How can I get my money back?'],
];
const negatives = [
  ['Is milk bad for cats?', 'Is cat milk bad?'],
  ['Why do dogs bite people?', 'Why do people bite dogs?'],
  ['How do I open an account?', 'How do I close an account?'],
  ['How do I convert miles to kilometres?', 'How do I convert kilometres to miles?'],
  ['What is the largest planet?', 'What is the smallest planet?'],
  ['Tell me a joke', 'What is a joke?'],
  ['What is the capital of Austria?', 'What is the capital of Australia?'],
  ['How do I cancel a subscription?', 'Where can I cancel a subscription?'],
  ['How do I cancel a subscription?', 'How do I cancel my subscription?'],
  ['What is the boiling point of water?', 'What is the freezing point of water?'],
  ['Is a refund allowed after 7 days?', 'Is a refund allowed after 70 days?'],
  ['Is a refund allowed after 7 days?', 'Is a refund allowed before 7 days?'],
  ['Is a refund allowed after 7 days?', 'Is a refund not allowed after 7 days?'],
  ['Which foods are safe for dogs?', 'Which foods are unsafe for dogs?'],
  ['Convert 10 USD to INR', 'Convert 10 INR to USD'],
  ['What is 5!', 'What is 5?'],
  ['What is 5²?', 'What is 52?'],
  ['Transfer from team A to B', 'Transfer from team B to A'],
  ['Write a greeting for 9876543210', 'Write a greeting for 9123456780'],
  ['How can I get a refund?', 'Can I get a refund?'],
  ['What is the refund policy?', 'What is the return policy?'],
  ['How do I reset a device?', 'How do I reset an account?'],
  ['Where is package TMT-1001?', 'Where is package TMT-1002?'],
  ['Compare -4 and 2', 'Compare 4 and 2'],
  ['What is the exchange rate today?', 'What is the exchange rate yesterday?'],
  ['How is RAM used?', 'How is ram used?'],
];

const service = new EmbeddingService();
const known = new Map();
async function inspect(content) {
  if (known.has(content)) return known.get(content);
  const redact = new Redactor();
  const chat = redact.request({ temperature: 0, model: 'auto', messages: [{ role: 'user', content }] });
  const key = !redact.found && cacheKey(chat, 'cheapest', 'a', '1');
  const vector = key && await service.encode(content);
  known.set(content, { key, vector });
  return known.get(content);
}
await service.onApplicationBootstrap();
try {
  assert.ok(service.ready(), 'Missing local model. Run npm run model:setup');
  const results = [];
  for (const [same, cases] of [[true, positives], [false, negatives]]) {
    for (const [a, b] of cases) {
      const left = await inspect(a);
      const right = await inspect(b);
      const score = left.vector && right.vector && left.vector.reduce((s, x, j) => s + x * right.vector[j], 0);
      const guards = !!left.key && !!right.key && left.key.critical === right.key.critical && left.key.scope === right.key.scope;
      results.push({ a, b, score, same, guards });
    }
  }
  for (const threshold of [0.8, 0.85, 0.9, 0.95, 0.98]) {
    const accepted = results.filter(({ score }) => score && score >= threshold);
    const hit = accepted.filter(({ guards }) => guards);
    const correct = hit.filter(({ same }) => same).length;
    const wrong = hit.length - correct;
    const rawWrong = accepted.filter(({ same }) => !same).length;
    console.log(`${threshold} · ${correct}/${positives.length} paraphrases · ${wrong}/${negatives.length} wrong hits · ${rawWrong} near misses above cosine threshold`);
    assert.equal(wrong, 0, JSON.stringify(hit.filter((pair) => !pair.same)));
    if (threshold === 0.85) assert.ok(correct >= 20, 'Unexpected decline in useful matches');
  }
} finally {
  await service.onApplicationShutdown();
}
