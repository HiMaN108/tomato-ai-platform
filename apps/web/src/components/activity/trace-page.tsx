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

export async function TracePage({ role, params }: { role: "admin" | "member"; params: Promise<{ id: string }> }) {
  const user = await requireRole(role);
  const home = role === "admin" ? "/admin" : "/team";
  const trace = await findData<Trace>(`${home}/traces/${encodeURIComponent((await params).id)}`);
  if (!trace) notFound();

  const total = Math.max(1, trace.latency_ms);
  const facts: [string, ReactNode][] = [
    ...(role === "admin" ? [["Team", trace.team ?? "Deleted team"] as [string, ReactNode]] : []),
    ["Answered by", trace.model ? `${trace.model} (${trace.provider})` : "Nobody"],
    ["AI choice", routeName(trace.route)],
    ["Total time", duration(trace.latency_ms)],
    ["First word after", trace.stream ? duration(trace.first_token_ms) : "Sent as one piece"],
    ["Our own delay", duration(trace.overhead_ms)],
    ["Tokens", `${count(trace.prompt_tokens)} in, ${count(trace.total_tokens - trace.prompt_tokens)} out`],
    ["Cost", spent(trace.cost_inr)],
    ["HTTP status", trace.status],
  ];
  return (
    <Shell user={user} title="Request">
      <Link href={`${home}/activity`} className="mb-4 inline-block text-sm text-brand underline">← All activity</Link>
      <section className="card">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Outcome trace={trace} />
          <span className="text-sm text-muted">{dateTime(trace.created_at)}</span>
          <span className="flex items-center gap-2 text-sm"><code className="break-all">{trace.request_id}</code><CopyButton text={trace.request_id} label="Copy ID" className="btn-quiet" /></span>
        </div>
        {trace.error_code && <p className="mb-4 rounded-md bg-page p-3 text-sm">{errors[trace.error_code] ?? "The request was refused."} <code className="text-muted">{trace.error_code}</code></p>}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label}><dt className="text-sm text-muted">{label}</dt><dd className="mt-0.5 break-words font-medium">{value}</dd></div>
          ))}
        </dl>
      </section>
      <section className="card">
        <h2 className="mb-4 font-semibold">What the gateway tried<HelpTip topic="attempts" label="What the gateway tried" /></h2>
        {trace.attempts.length === 0 && <p className="text-sm text-muted">Nothing. The request was stopped before it reached an AI, so it cost nothing.</p>}
        <ol className="space-y-4 text-sm">
          {trace.attempts.map((attempt, i) => {
            const ok = attempt.result === "ok";
            // For a stream, the winning attempt goes on until the last word.
            const ms = ok && trace.stream ? trace.latency_ms - attempt.start_ms : attempt.duration_ms;
            return (
              <li key={i}>
                <div className="flex flex-wrap justify-between gap-x-4">
                  <span><span aria-hidden>{ok ? "✓" : attempt.result === "skipped" ? "–" : "✕"}</span> <strong className="font-medium">{attempt.model}</strong> <span className="capitalize text-muted">{attempt.provider}</span></span>
                  <span className="text-muted">{results[attempt.result] ?? `Failed with HTTP ${attempt.status ?? "error"}`}{ms >= 1 && `, ${duration(ms)}`}</span>
                </div>
                <div aria-hidden className="mt-1.5 h-2 rounded bg-page">
                  <div
                    className={`h-full origin-left rounded ${ok ? "bg-green-600" : "bg-brand"}`}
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
