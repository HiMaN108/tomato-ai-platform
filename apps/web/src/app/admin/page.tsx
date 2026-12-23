import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { HelpTip } from "@/components/help-tip";
import { Meter } from "@/components/meter";
import { Shell } from "@/components/shell";
import { count, day, inr, spent } from "@/lib/format";
import { getData, requireRole } from "@/lib/server-api";
import type { ProviderHealth, Team } from "@/lib/types";
import { CreateTeam } from "./create-team";
import { EditLimits } from "./edit-limits";
import { PolicySelect } from "./policy-select";
import { Providers } from "./providers";

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const user = await requireRole("admin");
  const showTests = (await searchParams).tests === "show";
  const [allTeams, providers] = await Promise.all([
    getData<Team[]>("/admin/teams"),
    getData<ProviderHealth[]>("/admin/providers"),
  ]);
  const teams = allTeams.filter((team) => showTests || !team.is_test);
  const testCount = allTeams.filter((team) => team.is_test).length;
  return (
    <Shell user={user} title="Admin">
      <AutoRefresh seconds={10} />
      <Providers providers={providers} />
      <section className="card overflow-x-auto">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Teams<HelpTip topic="teams" label="Teams" /></h2>
          {testCount > 0 && (
            <Link href={showTests ? "/admin" : "/admin?tests=show"} scroll={false} className="text-sm text-brand underline">
              {showTests ? "Hide test teams" : `Show ${testCount} test teams`}
            </Link>
          )}
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Team</th>
              <th>AI choice<HelpTip topic="policy" label="AI choice" /></th>
              <th>Requests / min<HelpTip topic="rpm" label="Requests per minute" /></th>
              <th>INR budget<HelpTip topic="budgetInr" label="INR budget" /></th>
              <th>Token budget<HelpTip topic="budgetTokens" label="Token budget" /></th>
              <th>Created</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {teams.map((team) => (
              <tr key={team.id}>
                <td className="font-medium">{team.name}</td>
                <td><PolicySelect team={team} /></td>
                <td>{count(team.rpm)}</td>
                <td><Meter used={team.spent_inr} limit={team.budget_inr} usedText={spent(team.spent_inr)} limitText={inr(team.budget_inr)} /></td>
                <td><Meter used={team.spent_tokens} limit={team.budget_tokens} usedText={count(team.spent_tokens)} limitText={count(team.budget_tokens)} /></td>
                <td>{day(team.created_at)}</td>
                <td><EditLimits team={team} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {teams.length === 0 && <p className="p-3 text-sm text-muted">No teams yet. Create the first one below.</p>}
      </section>
      <CreateTeam />
    </Shell>
  );
}
