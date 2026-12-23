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
  created_at: string;
  /** This month. */
  spent_inr: number;
  spent_tokens: number;
};

export type ApiKey = { id: string; name: string; prefix: string; created_at: string; revoked_at: string | null };
