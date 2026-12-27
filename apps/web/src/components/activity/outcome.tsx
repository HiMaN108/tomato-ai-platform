import type { TraceRow } from "@/lib/types";

const outcomes: Record<TraceRow["outcome"], { name: string; icon: string; color: string }> = {
  ok: { name: "Answered", icon: "✓", color: "bg-green-100 text-green-900" },
  failed: { name: "Failed", icon: "✕", color: "bg-red-100 text-red-900" },
  limited: { name: "Over limit", icon: "!", color: "bg-amber-100 text-amber-900" },
  rejected: { name: "Bad request", icon: "!", color: "bg-stone-200 text-stone-800" },
  client_left: { name: "Caller left", icon: "–", color: "bg-stone-200 text-stone-800" },
};

export function Outcome({ trace }: { trace: Pick<TraceRow, "outcome" | "fallback" | "error_code"> }) {
  const { name, icon, color } = outcomes[trace.outcome];
  return (
    <span className="inline-flex flex-wrap gap-1">
      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${color}`}><span aria-hidden>{icon}</span> {trace.error_code === "content_policy_violation" ? "Blocked" : name}</span>
      {trace.fallback && <span className="whitespace-nowrap rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-900"><span aria-hidden>↪</span> Rescued</span>}
    </span>
  );
}
