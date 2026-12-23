export type ProviderName = 'groq' | 'gemini' | 'openai';

export interface Provider {
  name: ProviderName;
  baseUrl: string;
  apiKey: string;
}

export interface Model {
  model: string;
  usdPerMillion: { input: number; output: number };
  /** Higher is better. Our own first estimate, to be replaced by scores from our evals. */
  quality: number;
  /** Used until real calls have been measured. */
  typicalMs: number;
}

export interface Target extends Model {
  provider: Provider;
}

// Prices read on 22 Dec 2026. Gemini 3.6 Flash doubles on 1 Jan 2027.
const PROVIDERS: { name: ProviderName; baseUrl: string; keyVariable: string; models: Model[] }[] = [
  {
    name: 'groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyVariable: 'GROQ_API_KEY',
    models: [
      { model: 'openai/gpt-oss-20b', usdPerMillion: { input: 0.17, output: 0.36 }, quality: 2, typicalMs: 400 },
      { model: 'openai/gpt-oss-120b', usdPerMillion: { input: 0.33, output: 0.71 }, quality: 4, typicalMs: 600 },
    ],
  },
  {
    name: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyVariable: 'GEMINI_API_KEY',
    models: [
      { model: 'gemini-3.5-flash-lite', usdPerMillion: { input: 0.3, output: 2.5 }, quality: 3, typicalMs: 1500 },
      { model: 'gemini-3.6-flash', usdPerMillion: { input: 0.75, output: 3.75 }, quality: 5, typicalMs: 2500 },
    ],
  },
  {
    name: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    keyVariable: 'OPENAI_API_KEY',
    models: [{ model: 'gpt-6-luna', usdPerMillion: { input: 0.1, output: 0.5 }, quality: 3, typicalMs: 1000 }],
  },
];

/** Every model we can call: only providers with a key are included. */
export function loadTargets(environment: NodeJS.ProcessEnv): Target[] {
  return PROVIDERS.flatMap(({ name, baseUrl, keyVariable, models }) => {
    const apiKey = environment[keyVariable];
    return apiKey ? models.map((model) => ({ ...model, provider: { name, baseUrl, apiKey } })) : [];
  });
}
