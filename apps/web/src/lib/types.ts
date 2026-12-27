export type User = { id: string; email: string; role: "admin" | "member"; team_id: string | null };

export type Policy = "cheapest" | "fastest" | "best_quality";

export type ProviderHealth = {
  provider: string;
  model: string;
  state: "closed" | "open" | "half_open" | "cooling_down";
  first_token_ms: number;
  usd_per_million: { input: number; output: number };
};

export type Team = {
  id: string;
  name: string;
  rpm: number;
  budget_inr: number | null;
  budget_tokens: number | null;
  routing_policy: Policy;
  is_test: boolean;
  blocked_topics: string[];
  cache_enabled: boolean;
  cache_ttl_seconds: number;
  cache_threshold: number;
  created_at: string;
  /** This month. */
  spent_inr: number;
  spent_tokens: number;
};

export type ApiKey = { id: string; name: string; prefix: string; created_at: string; revoked_at: string | null };

export type Activity = {
  totals: {
    requests: number;
    answered: number;
    failed: number;
    limited: number;
    fallbacks: number;
    cache_hits: number;
    cache_lookups: number;
    cache_hit_rate: number | null;
    p50_ms: number | null;
    p95_ms: number | null;
    overhead_p95_ms: number | null;
    cost_inr: number;
  };
  timeline: { at: string; requests: number; failed: number; p50_ms: number | null; p95_ms: number | null }[];
  spend: { team_id: string; team: string; cost_inr: number; requests: number }[];
};

export type TraceRow = {
  request_id: string;
  created_at: string;
  team: string | null;
  outcome: "ok" | "failed" | "limited" | "rejected" | "client_left";
  status: number;
  error_code: string | null;
  route: string | null;
  provider: string | null;
  model: string | null;
  stream: boolean;
  fallback: boolean;
  cache_hit: boolean;
  cache_status: string;
  source: string;
  prompt_version: number | null;
  total_tokens: number;
  cost_inr: number;
  latency_ms: number;
};

export type Trace = TraceRow & {
  variant: string | null;
  parent_request_id: string | null;
  output_agrees: boolean | null;
  team_id: string;
  prompt_tokens: number;
  completion_tokens: number;
  first_token_ms: number | null;
  overhead_ms: number | null;
  attempts: { phase?: string; cost_inr?: number; tokens?: number; provider: string; model: string; result: string; status: number | null; start_ms: number; duration_ms: number }[];
};
