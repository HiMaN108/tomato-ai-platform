"use client";

import { GitCompareArrows, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { ErrorText, Field } from "@/components/field";
import { send } from "@/lib/client-api";
import { count, dateTime, duration, spent } from "@/lib/format";
import { useAction } from "@/lib/use-action";
import type { ExperimentReport, Models, Workspace } from "@/lib/workspace";
import { TrafficPicture } from "./traffic-picture";

const modeName = { shadow: "Shadow traffic", split: "A/B routing" };

export function Experiments({ base, activity, models, reports, simulated }: Workspace & { simulated: boolean; models: Models; reports: ExperimentReport[] }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [split, setSplit] = useState(false);
  const [picked, setPicked] = useState("");
  const [percent, setPercent] = useState("10");
  const active = reports.find((r) => !r.ended_at);
  const candidates = models.models.filter((model) => model !== models.primary);
  const share = Math.min(split ? 99 : 100, Math.max(1, Math.round(Number(percent)) || 1));
  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(async () => {
      await send("POST", `${base}/experiments`, {
        mode: data.get("mode"), candidate: data.get("candidate"), sample_percent: Number(data.get("percent")),
        hours: Number(data.get("hours")), acknowledge_charges: data.has("charges"),
      });
      setSplit(false);
      router.refresh();
    });
  }

  return (
    <section className="card space-y-4" id="experiments">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title"><GitCompareArrows size={19} />Traffic experiments</h2>
        {reports.length > 0 && <button type="button" className="btn-quiet" onClick={() => router.refresh()}><RefreshCw size={15} />Refresh report</button>}
      </div>
      <p className="hint">Test a new model on a small share of real questions before you switch to it. This team uses {models.primary} now. Only simple questions sent with Auto take part. Questions with personal data never do.</p>
      {active ? (
        <>
          <AutoRefresh seconds={10} />
          <div className="aside flex flex-wrap items-center justify-between gap-3">
            <div>
              <strong className="success">Active · {modeName[active.mode]}</strong>
              <p className="mt-1">{active.sample_percent}% to {active.candidate} until {dateTime(active.expires_at)} IST</p>
              <Link className="link" href={`${base}/playground`}>Try in Playground →</Link>
            </div>
            <button className="btn-quiet text-brand-dark" type="button" disabled={busy} onClick={() => void run(async () => {
              await send("POST", `${base}/experiments/${active.id}/stop`, {});
              router.refresh();
            })}>Stop experiment</button>
          </div>
          <Results report={active} activity={activity} />
        </>
      ) : !candidates.length ? <p className="aside">Configure another model to compare traffic.</p> : (
        <form method="post" onSubmit={start} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1.6fr_1fr_1fr]">
            <label className="label">Mode
              <select className="input" name="mode" aria-label="Mode" value={split ? "split" : "shadow"} onChange={(e) => setSplit(e.target.value === "split")}>
                <option value="shadow">Shadow traffic</option><option value="split">A/B routing</option>
              </select>
            </label>
            <label className="label">Candidate model
              <select className="input" name="candidate" aria-label="Candidate model" value={picked || candidates[0]} onChange={(e) => setPicked(e.target.value)} required>
                {candidates.map((model) => <option key={model}>{model}</option>)}
              </select>
            </label>
            <Field label="Traffic (%)" name="percent" type="number" min={1} max={split ? 99 : 100} required value={percent} onChange={(e) => setPercent(e.target.value)} />
            <Field label="Duration (hours)" name="hours" type="number" min={1} max={24} required defaultValue={1} />
          </div>
          <TrafficPicture split={split} percent={share} primary={models.primary} candidate={picked || candidates[0]} />
          <p className="hint">{split
            ? "Some customers get the new model’s answers, so choose this only when you already trust it. Saved answers are switched off for both groups, to keep the test fair."
            : "The safest way to test. The new model works in the background, so each copied question can be charged twice."}</p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="label flex items-center gap-2"><input type="checkbox" name="charges" required />{simulated ? "Use the local provider simulators for this test." : "I approve provider charges within this team’s limits."}</label>
            <button className="btn" disabled={busy}>Start experiment</button>
          </div>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
      {reports.filter((r) => r.ended_at).map((r) => (
        <details className="border-t border-line pt-4" key={r.id}>
          <summary className="cursor-pointer break-words text-sm font-medium">{modeName[r.mode]} · {r.sample_percent}% to {r.candidate} · Ended {dateTime(r.ended_at!)} IST</summary>
          <Results report={r} activity={activity} />
        </details>
      ))}
    </section>
  );
}

function Results({ report, activity }: { report: ExperimentReport; activity: string }) {
  const candidate = report.arms?.find((a) => a.variant === "candidate");
  if (!report.arms) return <p className="hint">Waiting for eligible traffic. New traces can take a few seconds to appear.</p>;
  return (
    <div className="mt-3 space-y-3">
      <div className="overflow-x-auto">
        <table className="table stacked tabular-nums">
          <thead><tr><th>Group</th><th>Models used</th><th>Answered</th><th>Fallbacks</th><th>Mean</th><th>p95</th><th>Mean cost</th><th>Total cost</th></tr></thead>
          <tbody>
            {report.arms.map((arm) => (
              <tr key={arm.variant}>
                <td data-label="Group" className="font-medium capitalize">{arm.variant}</td>
                <td data-label="Models used">{arm.models.join(", ") || "–"}</td>
                <td data-label="Answered">{count(arm.successes)} / {count(arm.requests)}</td>
                <td data-label="Fallbacks">{count(arm.fallbacks)}</td>
                <td data-label="Mean">{duration(arm.mean_ms)}</td>
                <td data-label="p95">{duration(arm.p95_ms)}</td>
                <td data-label="Mean cost">{spent(arm.cost_inr / arm.requests)}</td>
                <td data-label="Total cost">{spent(arm.cost_inr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Times cover completed requests. Costs include failed requests with usage.
        {report.mode === "shadow" && ` ${candidate?.matches ?? 0} of ${candidate?.compared ?? 0} paired answers matched after normalizing spacing. Agreement doesn’t measure correctness.`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <span className="hint">Latest traces</span>
        {report.examples?.map((e) => <Link className="link capitalize" key={e.request_id} href={`${activity}/${e.request_id}`}>{e.variant} · {e.output_agrees == null ? e.outcome : e.output_agrees ? "Match" : "Differs"} ↗</Link>)}
      </div>
    </div>
  );
}
