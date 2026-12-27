export type Experiment = {
  id: string; mode: "shadow" | "split"; candidate: string; sample_percent: number; expires_at: string;
};
export type ExperimentReport = Experiment & {
  started_at: string; ended_at: string | null;
  arms: null | {
    variant: "candidate" | "control"; requests: number; successes: number; fallbacks: number;
    compared: number; matches: number; mean_ms: number | null; p95_ms: number | null; cost_inr: number; models: string[];
  }[];
  examples: null | {
    request_id: string; parent_request_id: string | null; variant: string; model: string | null;
    outcome: string; output_agrees: boolean | null;
  }[];
};
export type Models = { primary: string; experiment: Experiment | null; models: string[]; providers: string[]; provider_by_model: Record<string, string>; cache_available: boolean };
export type Workspace = { base: string; activity: string };
export type Version = { version: number; instructions: string; template: string; variables: string[]; created_at: string };
export type Prompt = {
  id: string; name: string; live_version: number | null; versions: Version[];
  history: { id: number; version: number; created_at: string }[] | null;
};
export type Dataset = { id: string; name: string; size: number };
export type Item = { variables: Record<string, string>; expected: string };
export type Run = {
  id: string; created_at: string; prompt_id: string; prompt: string; dataset: string;
  total: number; pending: number; failed: number; cancelled_at: string | null; resume_at: string | null;
};
export type Report = {
  summary: {
    version: number; model: string; attempted: number; total: number; failed: number;
    accuracy: number | null; latency_ms: number | null; cost_inr: number;
  }[];
  rows: (Item & {
    position: number; request_id: string; version: number; model: string; state: string;
    correct: boolean | null; output: string | null; error_code: string | null; latency_ms: number | null; cost_inr: number;
  })[];
};
export type Order = {
  order_id: string; item: string; amount_inr: number; status: string; age_hours: number;
  eligible: boolean; refunded: boolean; refund_id: string | null;
};
export type Resolution = {
  order: Order; decision: string; reply?: string; error?: string;
  steps: { request_id: string; model?: string; tool?: string; detail: string; cost_inr?: number }[];
};
export type Preview = {
  request_id: string; error?: { code: string; message: string }; content?: string;
  model: string; provider: string; cache: string; fallback: boolean; cost_inr: number;
  latency_ms: number; usage: { total_tokens: number };
};
