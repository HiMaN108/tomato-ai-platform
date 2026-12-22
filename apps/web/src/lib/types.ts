export type User = { id: string; email: string; role: "admin" | "member"; team_id: string | null };

export type Team = {
  id: string;
  name: string;
  rpm: number;
  budget_inr: number | null;
  budget_tokens: number | null;
  created_at: string;
};

export type ApiKey = { id: string; name: string; prefix: string; created_at: string; revoked_at: string | null };
