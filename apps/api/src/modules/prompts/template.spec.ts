import { parseTemplate, parseVariables, promptInput, render } from './template.js';

it('renders variables exactly once, including literal replacement characters', () => {
  const template = parseTemplate('Use {{language}}', 'Order {{id}} in {{ language }}');
  expect(template.variables).toEqual(['language', 'id']);
  expect(render(template, { language: 'Hindi', id: '$&{{language}}' })[1].content).toBe('Order $&{{language}} in Hindi');
  expect(() => render(template, { language: 'Hindi' })).toThrow();
  expect(() => render(template, { language: 'Hindi', id: '42', extra: 'x' })).toThrow();
});

it('rejects expressions, malformed references and personal data in stored assets', () => {
  for (const text of ['{{value.x}}', '{{ }}', '{{bad', 'Call 9876543210', '{{constructor}}']) expect(() => parseTemplate('', text)).toThrow();
  expect(() => parseVariables({ email: 'qa@example.org' }, true)).toThrow();
  expect(() => promptInput({ name: 'test', version: 0 })).toThrow();
  expect(() => promptInput({ name: 'test', variables: { id: 123 } })).toThrow();
});
