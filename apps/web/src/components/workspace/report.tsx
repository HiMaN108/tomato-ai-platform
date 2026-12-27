"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { send } from "@/lib/client-api";
import { dateTime, duration, spent } from "@/lib/format";
import { useAction } from "@/lib/use-action";
import type { Report, Run, Workspace } from "@/lib/workspace";
import { ErrorText } from "@/components/field";

/** Says in one sentence which version was right more often, over both models. */
function compare(summary: Report["summary"]): string | null {
  const scores = new Map<number, number[]>();
  for (const { version, accuracy } of summary) {
    if (accuracy === null) return null;
    scores.set(version, [...(scores.get(version) ?? []), accuracy]);
  }
  const [best, other] = [...scores]
    .map(([version, all]) => ({ version, percent: Math.round((100 * all.reduce((a, b) => a + b, 0)) / all.length) }))
    .sort((a, b) => b.percent - a.percent);
  if (!best || !other) return null;
  return best.percent === other.percent
    ? `It is a tie. Both versions got ${best.percent}% right, so compare their time and cost.`
    : `v${best.version} did better. It got ${best.percent}% right, and v${other.version} got ${other.percent}%.`;
}

export function ComparisonReport({ report, current, base, activity }: Workspace & { report: Report; current: Run }) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  const verdict = current.pending === 0 && !current.cancelled_at ? compare(report.summary) : null;
  return (
    <section id="report" className="card scroll-mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title">{current.prompt} · {current.dataset}</h2>
        {current.pending > 0 ? <button type="button" className="btn-quiet" disabled={busy || !!current.cancelled_at} onClick={() => void run(async () => {
          await send("POST", `${base}/runs/${current.id}/cancel`, {});
          router.refresh();
        })}>Cancel remaining requests</button> : <Link className="link" href={`${base}/prompts?prompt=${current.prompt_id}`}>Review and promote →</Link>}
      </div>
      <ErrorText>{error}</ErrorText>
      {verdict && <p className="aside font-medium">{verdict}</p>}
      <p className="hint">Accuracy is the share of answers that match the right answer. A failed request counts as wrong. Mean time covers successful answers only.</p>
      {current.pending > 0 && current.resume_at && <p className="aside" role="status">Waiting for a rate limit to reset. Requests resume automatically around {dateTime(current.resume_at)}.</p>}
      {current.cancelled_at && <p role="status" className="hint">Cancelled. These are partial results.</p>}
      <div className="overflow-x-auto">
        <table className="table stacked tabular-nums">
          <thead><tr><th>Version</th><th>Model</th><th>Processed</th><th>Accuracy</th><th>Mean time</th><th>Total cost</th><th>Failed</th></tr></thead>
          <tbody>
            {report.summary.map((s) => (
              <tr key={`${s.version}/${s.model}`}>
                <td data-label="Version">v{s.version}</td><td data-label="Model">{s.model}</td><td data-label="Processed">{s.attempted} / {s.total}</td>
                <td data-label="Accuracy" className="font-semibold">{s.accuracy === null ? "–" : <span className="block min-w-24">{(s.accuracy * 100).toFixed(1)}%<span aria-hidden className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-line"><span className="bar-grows block h-full rounded-full bg-green-600" style={{ width: `${s.accuracy * 100}%` }} /></span></span>}</td>
                <td data-label="Mean time">{duration(s.latency_ms)}</td><td data-label="Total cost">{spent(s.cost_inr)}</td><td data-label="Failed">{s.failed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium">Inspect {report.rows.length} results and traces</summary>
        <div className="mt-4 max-h-[34rem] space-y-3 overflow-auto">
          {report.rows.map((row) => (
            <article className="aside" key={row.request_id}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <strong className="font-medium">Example {row.position} · v{row.version} · {row.model}</strong>
                {(row.state === "finished" || row.state === "failed") && <Link className="link" href={`${activity}/${row.request_id}`}>Trace ↗</Link>}
              </div>
              {Object.entries(row.variables).map(([k, v]) => <p key={k}>{k} · {v}</p>)}
              <p>Expected · {row.expected}</p>
              <p className={row.correct ? "success" : row.correct === false || row.error_code ? "text-brand-dark" : "text-muted"}>
                {row.correct ? "Matched" : row.correct === false ? "Mismatch" : row.state} · {row.output ?? row.error_code ?? "–"}
              </p>
            </article>
          ))}
        </div>
      </details>
    </section>
  );
}
