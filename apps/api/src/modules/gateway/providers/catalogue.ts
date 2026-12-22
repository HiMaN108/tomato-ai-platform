export type ProviderName = 'groq' | 'gemini' | 'openai';

export interface Provider {
  name: ProviderName;
  baseUrl: string;
  apiKey: string;
}

export interface Target {
  provider: Provider;
  model: string;
}

const PROVIDERS: { name: ProviderName; baseUrl: string; keyVariable: string; models: string[] }[] = [
  {
    name: 'groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyVariable: 'GROQ_API_KEY',
    models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'],
  },
  {
    name: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyVariable: 'GEMINI_API_KEY',
    models: ['gemini-3.5-flash-lite', 'gemini-3.6-flash'],
  },
  {
    name: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    keyVariable: 'OPENAI_API_KEY',
    models: ['gpt-6-luna'],
  },
];

/** Every model we can call: only providers with a key are included. */
export function loadTargets(environment: NodeJS.ProcessEnv): Target[] {
  return PROVIDERS.flatMap(({ name, baseUrl, keyVariable, models }) => {
    const apiKey = environment[keyVariable];
    return apiKey ? models.map((model) => ({ provider: { name, baseUrl, apiKey }, model })) : [];
  });
}
