/** Only the parts of the OpenAI format that the gateway reads. Everything else passes through. */
export interface ToolCall {
  index?: number;
  id?: string;
  type?: string;
  function?: { name?: string; arguments?: string };
  extra_content?: unknown;
}

export interface Message {
  role: string;
  content?: unknown;
  tool_calls?: ToolCall[];
  [field: string]: unknown;
}

export interface ChatRequest {
  model: string;
  messages: Message[];
  stream?: boolean;
  stream_options?: { include_usage?: boolean };
  [field: string]: unknown;
}

export interface Usage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  [field: string]: unknown;
}

export interface Completion {
  choices: { index: number; message: Message; finish_reason: string }[];
  usage?: Usage;
}

export interface Chunk {
  choices: { index: number; delta: Partial<Message>; finish_reason: string | null }[];
  usage?: Usage | null;
}
