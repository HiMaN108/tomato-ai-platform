import { count, spent } from "@/lib/format";
import type { Activity } from "@/lib/types";

const SHOWN = 8;

/** Largest first. The exact numbers are always visible, so no tooltip is needed. */
export function SpendBars({ spend }: { spend: Activity["spend"] }) {
  const most = spend[0]?.cost_inr || 1;
  const rest = spend.slice(SHOWN);
  return (
    <>
      <ul className="space-y-3 text-sm">
        {spend.slice(0, SHOWN).map(({ team_id, team, cost_inr, requests }) => (
          <li key={team_id}>
            <div className="mb-1 flex justify-between gap-3">
              <span className="truncate font-medium">{team}</span>
              <span className="whitespace-nowrap"><strong>{spent(cost_inr)}</strong> <span className="text-muted">for {count(requests)} {requests === 1 ? "request" : "requests"}</span></span>
            </div>
            <div aria-hidden className="bar-grows h-2 rounded-r bg-[#257de0] transition-[width] duration-700" style={{ width: `max(2px, ${(cost_inr / most) * 100}%)` }} />
          </li>
        ))}
      </ul>
      {rest.length > 0 && <p className="mt-3 text-sm text-muted">And {rest.length} more teams: {spent(rest.reduce((sum, { cost_inr }) => sum + cost_inr, 0))}</p>}
    </>
  );
}
