import { Shell } from "@/components/shell";
import { count, inr } from "@/lib/format";
import { getData, requireRole } from "@/lib/server-api";
import type { ApiKey, Team } from "@/lib/types";
import { ApiKeys } from "./api-keys";

export default async function TeamPage() {
  const user = await requireRole("member");
  const [team, keys] = await Promise.all([getData<Team>("/team"), getData<ApiKey[]>("/team/keys")]);
  const limits = [
    ["Requests per minute, per key", count(team.rpm)],
    ["INR budget", inr(team.budget_inr)],
    ["Token budget", count(team.budget_tokens)],
  ];
  return (
    <Shell user={user} title={team.name}>
      <dl className="grid gap-4 sm:grid-cols-3">
        {limits.map(([label, value]) => (
          <div key={label} className="card">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <ApiKeys keys={keys} />
    </Shell>
  );
}
