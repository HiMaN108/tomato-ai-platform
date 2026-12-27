import Link from "next/link";
import { AutoRefresh } from "@/components/auto-refresh";
import { HelpTip } from "@/components/help-tip";
import { Shell } from "@/components/shell";
import { count, dateTime, duration, routeName, spent } from "@/lib/format";
import type { HelpTopic } from "@/lib/help";
import { getData, requireRole } from "@/lib/server-api";
import type { Activity, TraceRow } from "@/lib/types";
import { LatencyChart } from "./latency-chart";
import { Outcome } from "./outcome";
import { SpendBars } from "./spend-bars";

type Params = Record<string, string | string[] | undefined>;
type Filters = { range: string; show: string; tests: string };

const ranges = { "1h": "Last hour", "24h": "Last 24 hours", "7d": "Last 7 days" };
const shows = { all: "All requests", problems: "Problems only" };

function Choices({ name, options, filters, home }: { name: keyof Filters; options: Record<string, string>; filters: Filters; home: string }) {
  return (
    <div className="flex max-w-full flex-wrap rounded-md border border-line bg-card p-0.5 text-sm">
      {Object.entries(options).map(([value, text]) => (
        <Link
          key={value} scroll={false} href={`${home}/activity?${new URLSearchParams({ ...filters, [name]: value })}`}
          aria-current={filters[name] === value ? "true" : undefined}
          className={`rounded px-2 py-1.5 transition sm:px-3 ${filters[name] === value ? "bg-ink text-white" : "text-muted hover:text-ink"}`}
        >
          {text}
        </Link>
      ))}
    </div>
  );
}

const requests = (n: number) => `${count(n)} ${n === 1 ? "request" : "requests"}`;

function summarize(totals: Activity["totals"], range: string): string {
  const { answered, failed, fallbacks, limited } = totals;
  if (totals.requests === 0) return `${range}: nobody has used the AI yet.`;
  const other = totals.requests - answered - failed - limited;
  return [
    `${range}: ${requests(totals.requests)}, and ${count(answered)} got an answer.`,
    failed ? `${requests(failed)} failed.` : "None failed.",
    fallbacks > 0 && `${count(fallbacks)} ${fallbacks === 1 ? "was" : "were"} rescued by a second AI after the first one failed.`,
    limited > 0 && `${count(limited)} went over a limit.`,
    other > 0 && `${count(other)} ${other === 1 ? "was" : "were"} blocked or cancelled.`,
  ].filter(Boolean).join(" ");
}

/** The same page for admins (every team) and members (their own team). The backend decides what each may see. */
export async function ActivityPage({ role, searchParams }: { role: "admin" | "member"; searchParams: Promise<Params> }) {
  const user = await requireRole(role);
  const isAdmin = role === "admin";
  const home = isAdmin ? "/admin" : "/team";
  const params = await searchParams;
  const filters: Filters = {
    range: Object.hasOwn(ranges, String(params.range)) ? String(params.range) : "24h",
    show: params.show === "problems" ? "problems" : "all",
    tests: params.tests === "show" ? "show" : "hide",
  };
  const query = new URLSearchParams(filters);
  const [{ totals, timeline, spend }, traces] = await Promise.all([
    getData<Activity>(`${home}/activity?${query}`),
    getData<TraceRow[]>(`${home}/traces?${query}`),
  ]);

  const finished = totals.answered + totals.failed;
  const tiles: { label: string; value: string; note: string; topic: HelpTopic }[] = [
    { label: "Requests", value: count(totals.requests), note: `${count(totals.answered)} answered`, topic: "requests" },
    { label: "Over a limit", value: count(totals.limited), note: "Refused, and cost nothing", topic: "overLimit" },
    { label: "Typical time (p50)", value: duration(totals.p50_ms), note: "Half are faster", topic: "typical" },
    { label: "Slow time (p95)", value: duration(totals.p95_ms), note: "95 of 100 are faster", topic: "slowest" },
    { label: "Error rate", value: finished ? `${((totals.failed / finished) * 100).toFixed(1)}%` : "–", note: `${count(totals.failed)} failed`, topic: "errorRate" },
    { label: "Spend", value: spent(totals.cost_inr), note: "All AI companies", topic: "spend" },
    { label: "Cache hit rate", value: totals.cache_hit_rate === null ? "–" : `${(100 * totals.cache_hit_rate).toFixed(1)}%`, note: `${count(totals.cache_hits)} of ${count(totals.cache_lookups)} lookups`, topic: "cache" },
    { label: "Rescued", value: count(totals.fallbacks), note: "Another AI answered", topic: "rescued" },
    { label: "Overhead (p95)", value: duration(totals.overhead_p95_ms), note: "Goal: under 50 ms", topic: "overhead" },
  ];

  return (
    <Shell user={user} title="Activity" guide="activity">
      <AutoRefresh seconds={5} />
      <div className="flex flex-wrap items-center gap-3">
        <Choices name="range" options={ranges} filters={filters} home={home} />
        {isAdmin && <Choices name="tests" options={{ hide: "Real teams", show: "With test teams" }} filters={filters} home={home} />}
      </div>
      <p className="text-lg">{summarize(totals, ranges[filters.range as keyof typeof ranges])}</p>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-3">
        {tiles.map(({ label, value, note, topic }) => (
          <div key={label} className="card">
            <dt className="flex items-center justify-between gap-1 text-sm text-muted">{label}<HelpTip topic={topic} label={label} /></dt>
            <dd className="mt-1 text-2xl font-semibold">{value}</dd>
            <dd className="text-xs text-muted">{note}</dd>
          </div>
        ))}
      </dl>
      <section className="card">
        <h2 className="mb-2 font-semibold">Response time</h2>
        {totals.answered > 0
          ? <LatencyChart points={timeline} showDates={filters.range === "7d"} />
          : <p className="text-sm text-muted">No answered requests in this period.</p>}
      </section>
      {isAdmin && (
        <section className="card">
          <h2 className="mb-3 font-semibold">Spend by team<HelpTip topic="spend" label="Spend by team" /></h2>
          {spend.length > 0 ? <SpendBars spend={spend} /> : <p className="text-sm text-muted">Nothing spent in this period.</p>}
        </section>
      )}
      <section className="card overflow-x-auto">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Requests<HelpTip topic="trace" label="Requests" /></h2>
          <Choices name="show" options={shows} filters={filters} home={home} />
        </div>
        <table className="table stacked">
          <thead>
            <tr><th>Time</th>{isAdmin && <th>Team</th>}<th>Result</th><th>Answered by</th><th>AI choice</th><th>Took</th><th>Tokens</th><th>Cost</th></tr>
          </thead>
          <tbody>
            {traces.map((trace) => (
              <tr key={trace.request_id}>
                <td data-label="Time" className="whitespace-nowrap"><Link href={`${home}/activity/${trace.request_id}`} className="text-brand underline">{dateTime(trace.created_at)}</Link></td>
                {isAdmin && <td data-label="Team">{trace.team ?? "Deleted team"}</td>}
                <td data-label="Result"><Outcome trace={trace} /></td>
                <td data-label="Answered by"><span>{trace.cache_hit ? "Cache" : trace.model ?? "–"}<span className="block text-xs capitalize text-muted">{trace.source}</span></span></td>
                <td data-label="AI choice">{routeName(trace.route)}</td>
                <td data-label="Took" className="whitespace-nowrap tabular-nums">{duration(trace.latency_ms)}</td>
                <td data-label="Tokens" className="tabular-nums">{count(trace.total_tokens)}</td>
                <td data-label="Cost" className="tabular-nums">{spent(trace.cost_inr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {traces.length === 0 && <p className="p-3 text-sm text-muted">{filters.show === "problems" ? "No problems in this period." : "No requests in this period."}</p>}
        {traces.length === 50 && <p className="p-3 text-sm text-muted">Showing the newest 50.</p>}
      </section>
    </Shell>
  );
}
