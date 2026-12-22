import { HelpTip } from "@/components/help-tip";
import { Shell } from "@/components/shell";
import { count, day, inr } from "@/lib/format";
import { getData, requireRole } from "@/lib/server-api";
import type { Team } from "@/lib/types";
import { CreateTeam } from "./create-team";

export default async function AdminPage() {
  const user = await requireRole("admin");
  const teams = await getData<Team[]>("/admin/teams");
  return (
    <Shell user={user} title="Teams">
      <section className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Team<HelpTip topic="teams" label="Team" /></th>
              <th>Requests / min<HelpTip topic="rpm" label="Requests per minute" /></th>
              <th>INR budget<HelpTip topic="budgetInr" label="INR budget" /></th>
              <th>Token budget<HelpTip topic="budgetTokens" label="Token budget" /></th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {teams.map((team) => (
              <tr key={team.id}>
                <td className="font-medium">{team.name}</td>
                <td>{count(team.rpm)}</td>
                <td>{inr(team.budget_inr)}</td>
                <td>{count(team.budget_tokens)}</td>
                <td>{day(team.created_at)}</td>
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
