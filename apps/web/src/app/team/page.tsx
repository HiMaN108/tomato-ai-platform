import type { ReactNode } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { HelpTip } from "@/components/help-tip";
import { Meter } from "@/components/meter";
import { Shell } from "@/components/shell";
import { count, inr, policyNames, spent } from "@/lib/format";
import type { HelpTopic } from "@/lib/help";
import { getData, requireRole } from "@/lib/server-api";
import type { ApiKey, Team } from "@/lib/types";
import { ApiKeys } from "./api-keys";

export default async function TeamPage() {
  const user = await requireRole("member");
  const [team, keys] = await Promise.all([getData<Team>("/team"), getData<ApiKey[]>("/team/keys")]);
  const settings: { label: string; value: ReactNode; topic: HelpTopic }[] = [
    { label: "AI choice", value: policyNames[team.routing_policy], topic: "policy" },
    { label: "Requests per minute, per key", value: count(team.rpm), topic: "rpm" },
    { label: "INR budget this month", value: <Meter used={team.spent_inr} limit={team.budget_inr} usedText={spent(team.spent_inr)} limitText={inr(team.budget_inr)} />, topic: "budgetInr" },
    { label: "Token budget this month", value: <Meter used={team.spent_tokens} limit={team.budget_tokens} usedText={count(team.spent_tokens)} limitText={count(team.budget_tokens)} />, topic: "budgetTokens" },
  ];
  return (
    <Shell user={user} title={team.name} guide="team">
      <AutoRefresh seconds={10} />
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {settings.map(({ label, value, topic }) => (
          <div key={label} className="card">
            <dt className="text-sm text-muted">{label}<HelpTip topic={topic} label={label} /></dt>
            <dd className="mt-1 text-xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="card grid gap-5 text-sm sm:grid-cols-2">
        <div><h2 className="font-medium">Saved answers (semantic cache)</h2><p className="hint mt-1">{team.cache_enabled ? `On. When a question is similar enough (${team.cache_threshold} out of 1), a saved answer is reused. Answers are kept for ${count(team.cache_ttl_seconds)} seconds.` : "Off. Every question gets a new answer."}</p></div>
        <div><h2 className="font-medium">Blocked topics</h2><p className="hint mt-1">{team.blocked_topics.length ? `The AI refuses to discuss: ${team.blocked_topics.join(", ")}.` : "None. Your admin can block topics for your team."}</p></div>
      </section>
      <ApiKeys keys={keys} />
    </Shell>
  );
}
