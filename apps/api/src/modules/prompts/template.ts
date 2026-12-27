import { BadRequestException } from '@nestjs/common';
import type { ChatRequest } from '../gateway/chat.types.js';
import { containsPii } from '../guardrails/redact.js';

const TOKEN = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]{0,39})\s*\}\}/g;
const NAME = /^[a-zA-Z][\w-]{0,63}$/;
const FIELD = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;
export type Variables = Record<string, string>;
export type Template = { instructions: string; template: string; variables: string[] };
export type PromptVersion = Template & { prompt_id: string; version: number };
export type PromptInput = { name: string; version?: number; variables: Variables };

export function assertName(name: unknown): asserts name is string {
  if (typeof name !== 'string' || !NAME.test(name) || containsPii(name)) throw new BadRequestException('Use a prompt name starting with a letter, then letters, digits, underscores or hyphens (up to 64 characters)');
}

export function assertText(value: string, limit: number, field: string): void {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || value.includes('\0')) throw new BadRequestException(`${field} must be 1–${limit} characters`);
  if (containsPii(value)) throw new BadRequestException(`Remove personal data and secrets from ${field} before saving`);
}

export function parseVariables(input: unknown, storing = false): Variables {
  if (!input || Array.isArray(input) || typeof input !== 'object' || Object.keys(input).length > 20) throw new BadRequestException('Use an object with up to 20 variables');
  let size = 0;
  for (const [key, value] of Object.entries(input)) {
    if (!FIELD.test(key) || ['constructor','prototype'].includes(key) || containsPii(key)) throw new BadRequestException('Invalid variable name');
    if (typeof value !== 'string' || !value.trim() || value.includes('\0') || value.length > 4000) throw new BadRequestException('Variables must be non-empty text of at most 4,000 characters');
    if (storing) assertText(value, 4000, 'dataset values');
    size += value.length;
  }
  if (size > 12_000) throw new BadRequestException('Variable values exceed 12,000 characters');
  return input as Variables;
}

export function promptInput(value: unknown): PromptInput {
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw new BadRequestException('prompt must be an object');
  const { name, version, variables } = value as PromptInput;
  assertName(name);
  if (version !== undefined && (!Number.isSafeInteger(version) || version <= 0 || version > 2_147_483_647)) throw new BadRequestException('Invalid prompt version');
  return { name, version, variables: parseVariables(variables === undefined ? {} : variables) };
}

export function parseTemplate(instructions: string, template: string): Template {
  if (instructions !== '') assertText(instructions, 4000, 'instructions');
  assertText(template, 8000, 'template');
  const variables = new Set<string>();
  let tokens = 0;
  for (const field of [instructions, template]) {
    const rest = field.replace(TOKEN, (_, name: string) => {
      variables.add(name);
      tokens++;
      return '';
    });
    if (/\{\{|\}\}/.test(rest) || tokens > 50) throw new BadRequestException('Use up to 50 {{variable}} placeholders');
  }
  parseVariables(Object.fromEntries([...variables].map((key) => [key, 'value'])));
  return { instructions, template, variables: [...variables] };
}

export function render(version: Template, values: Variables): ChatRequest['messages'] {
  if (Object.keys(values).length !== version.variables.length || version.variables.some((name) => !Object.hasOwn(values, name))) {
    throw new BadRequestException(`Provide exactly these variables: ${version.variables.join(', ') || 'none'}`);
  }
  // Replace once, with no evaluation or recursive interpolation of untrusted values.
  const fill = (template: string) => template.replace(TOKEN, (_, key: string) => values[key]);
  return [
    ...(version.instructions ? [{ role: 'system', content: fill(version.instructions) }] : []),
    { role: 'user', content: fill(version.template) },
  ];
}
