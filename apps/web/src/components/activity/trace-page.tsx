import { setTimeout as delay } from "node:timers/promises";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";
import { HelpTip } from "@/components/help-tip";
import { Shell } from "@/components/shell";
import { count, dateTime, duration, routeName, spent } from "@/lib/format";
import { findData, requireRole } from "@/lib/server-api";
import type { Trace } from "@/lib/types";
import { Outcome } from "./outcome";

const errors: Record<string, string> = {
  content_policy_violation: "The team's topic policy blocked this request.",
  policy_unavailable: "The classifier could not verify this request.",
  invalid_model_output: "The output still failed validation after one retry.",
  rate_limit_exceeded: "The key sent too many requests in one minute.",
  budget_exceeded: "The team has used its budget for this month.",
  daily_cap_reached: "The whole platform reached its spending cap for the day.",
  all_providers_failed: "Every AI that could answer had failed or was paused.",
  stream_interrupted: "The AI stopped in the middle of its answer.",
  invalid_request: "The request itself was wrong, so no AI could answer it.",
  internal_error: "Something went wrong inside the gateway.",
};

const results: Record<string, string> = {
  ok: "Answered",
  skipped: "Skipped: it was paused after failing often",
  timeout: "Too slow, so we stopped waiting",
  network: "Could not connect",
  client_left: "The caller left",
  bad_response: "Sent an answer we could not read",
  chaos: "Failed on purpose, for a test",
};

/** The request's story in one sentence, for people who do not read the details. */
function story(trace: Trace): string | null {
  if (trace.outcome !== "ok") return null;
  if (trace.cache_hit) return `A saved answer to a similar question was reused in ${duration(trace.latency_ms)}.`;
  return trace.fallback
    ? `The first AI could not answer, so ${trace.model} took over. The caller got an answer in ${duration(trace.latency_ms)}.`
    : `${trace.model} answered in ${duration(trace.latency_ms)}.`;
}

export async function TracePage({ role, params }: { role: "admin" | "member"; params: Promise<{ id: string }> }) {
  const user = await requireRole(role);
  const home = role === "admin" ? "/admin" : "/team";
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) notFound();
  const path = `${home}/traces/${id}`;
  let trace = await findData<Trace>(path);
  // A link from the playground can arrive before the asynchronous trace writer.
  for (const wait of [250, 650]) {
    if (trace) break;
    await delay(wait);
    trace = await findData<Trace>(path);
  }
  if (!trace) notFound();

  const total = Math.max(1, trace.latency_ms);
  const facts: [string, ReactNode][] = [
    ...(role === "admin" ? [["Team", trace.team ?? "Deleted team"] as [string, ReactNode]] : []),
    ["Answered by", trace.model ? `${trace.model} (${trace.provider})` : "Nobody"],
    ["Source", trace.source],
    ...(trace.variant ? [["Experiment group", trace.variant] as [string, ReactNode]] : []),
    ...(trace.parent_request_id ? [["Original request", <Link className="link" key="parent" href={`${home}/activity/${trace.parent_request_id}`}>View primary trace ↗</Link>] as [string, ReactNode]] : []),
    ...(trace.output_agrees != null ? [["Compared answers", trace.output_agrees ? "Match" : "Different"] as [string, ReactNode]] : []),
    ["Cache", trace.cache_status],
    ["Prompt version", trace.prompt_version ? `v${trace.prompt_version}` : "–"],
    ["AI choice", routeName(trace.route)],
    ["Total time", duration(trace.latency_ms)],
    ["First word after", trace.stream ? duration(trace.first_token_ms) : "Sent as one piece"],
    ["Our own delay", duration(trace.overhead_ms)],
    ["Tokens", `${count(trace.prompt_tokens)} in, ${count(trace.total_tokens - trace.prompt_tokens)} out`],
    ["Cost", spent(trace.cost_inr)],
    ["HTTP status", trace.status],
  ];
  return (
    <Shell user={user} title="Request" guide="trace" teamId={trace.team_id}>
      <Link href={`${home}/activity`} className="mb-4 inline-block text-sm text-brand underline">← All activity</Link>
      <section className="card">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Outcome trace={trace} />
          <span className="text-sm text-muted">{dateTime(trace.created_at)}</span>
          <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm"><code className="min-w-0 break-all">{trace.request_id}</code><CopyButton text={trace.request_id} label="Copy ID" className="btn-quiet" /></span>
        </div>
        {story(trace) && <p className="mb-5 text-lg">{story(trace)}</p>}
        {trace.error_code && <p className="mb-4 rounded-md bg-page p-3 text-sm">{errors[trace.error_code] ?? "The request was refused."} <code className="text-muted">{trace.error_code}</code></p>}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="mt-0.5 break-words font-medium">{value}</dd></div>
          ))}
        </dl>
      </section>
      <section className="card">
        <h2 className="mb-4 font-semibold">What the gateway tried<HelpTip topic="attempts" label="What the gateway tried" /></h2>
        {trace.attempts.length === 0 && <p className="text-sm text-muted">{trace.cache_hit ? "A saved answer was available. No model call was needed." : "The request was stopped before reaching a provider."}</p>}
        <ol className="space-y-4 text-sm">
          {trace.attempts.map((attempt, i) => {
            const ok = attempt.result === "ok";
            // For a stream, the winning attempt goes on until the last word.
            const ms = ok && trace.stream && i === trace.attempts.length - 1 ? trace.latency_ms - attempt.start_ms : attempt.duration_ms;
            return (
              <li key={i}>
                <div className="flex flex-wrap justify-between gap-x-4">
                  <span><span aria-hidden>{ok ? "✓" : attempt.result === "skipped" ? "–" : "✕"}</span> <strong className="font-medium">{attempt.phase && <span className="mr-2 capitalize">{attempt.phase}</span>}{attempt.model}</strong> <span className="capitalize text-muted">{attempt.provider}</span></span>
                  <span className="text-muted">{results[attempt.result] ?? `Failed with HTTP ${attempt.status ?? "error"}`}{attempt.cost_inr !== undefined && ` · ${spent(attempt.cost_inr)}`}{ms >= 1 && `, ${duration(ms)}`}</span>
                </div>
                <div aria-hidden className="mt-1.5 h-2 rounded bg-page">
                  <div
                    className={`bar-grows h-full rounded ${ok ? "bg-green-600" : "bg-brand"}`}
                    style={{ marginLeft: `${Math.min(99, (attempt.start_ms / total) * 100)}%`, width: `max(3px, ${Math.min(100, (ms / total) * 100)}%)`, maxWidth: `${100 - Math.min(99, (attempt.start_ms / total) * 100)}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </Shell>
  );
}
