"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { send } from "@/lib/client-api";
import { dateTime, duration, spent } from "@/lib/format";
import { useAction } from "@/lib/use-action";
import type { Report, Run, Workspace } from "@/lib/workspace";
import { ErrorText } from "@/components/field";

export function ComparisonReport({ report, current, base, activity }: Workspace & { report: Report; current: Run }) {
  const router = useRouter();
  const { run, busy, error } = useAction();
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
      <p className="hint">Accuracy uses exact answers after normalizing case and spaces. Failures count as incorrect. Time is the mean of successful responses. Costs include every billed attempt.</p>
      {current.pending > 0 && current.resume_at && <p className="aside" role="status">Waiting for the team’s rate limit to reset. Requests resume automatically around {dateTime(current.resume_at)}.</p>}
      {current.cancelled_at && <p role="status" className="hint">Cancelled. These are partial results.</p>}
      <div className="overflow-x-auto">
        <table className="table stacked tabular-nums">
          <thead><tr><th>Version</th><th>Model</th><th>Processed</th><th>Accuracy</th><th>Mean time</th><th>Total cost</th><th>Failed</th></tr></thead>
          <tbody>
            {report.summary.map((s) => (
              <tr key={`${s.version}/${s.model}`}>
                <td data-label="Version">v{s.version}</td><td data-label="Model">{s.model}</td><td data-label="Processed">{s.attempted} / {s.total}</td>
                <td data-label="Accuracy" className="font-semibold">{s.accuracy === null ? "–" : `${(s.accuracy * 100).toFixed(1)}%`}</td>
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
