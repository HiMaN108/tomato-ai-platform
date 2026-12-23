import { HelpTip } from "@/components/help-tip";
import { Shell } from "@/components/shell";
import { count, inr, policyNames } from "@/lib/format";
import type { HelpTopic } from "@/lib/help";
import { getData, requireRole } from "@/lib/server-api";
import type { ApiKey, Team } from "@/lib/types";
import { ApiKeys } from "./api-keys";

export default async function TeamPage() {
  const user = await requireRole("member");
  const [team, keys] = await Promise.all([getData<Team>("/team"), getData<ApiKey[]>("/team/keys")]);
  const settings: { label: string; value: string; topic: HelpTopic }[] = [
    { label: "AI choice", value: policyNames[team.routing_policy], topic: "policy" },
    { label: "Requests per minute, per key", value: count(team.rpm), topic: "rpm" },
    { label: "INR budget", value: inr(team.budget_inr), topic: "budgetInr" },
    { label: "Token budget", value: count(team.budget_tokens), topic: "budgetTokens" },
  ];
  return (
    <Shell user={user} title={team.name}>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {settings.map(({ label, value, topic }) => (
          <div key={label} className="card">
            <dt className="text-sm text-muted">{label}<HelpTip topic={topic} label={label} /></dt>
            <dd className="mt-1 text-xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <ApiKeys keys={keys} />
    </Shell>
  );
}
