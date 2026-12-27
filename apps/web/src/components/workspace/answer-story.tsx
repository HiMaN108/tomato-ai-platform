import { Archive, Bot, Gauge, Hand, ReceiptIndianRupee, ShieldCheck } from "lucide-react";
import { Tracker } from "@/components/tracker";
import { duration, spent } from "@/lib/format";
import type { Stop } from "@/lib/guides";
import type { Preview } from "@/lib/workspace";

/** Which stop turned the request away. The gateway checks them in this order. */
const stoppedBy: Record<string, number> = {
  rate_limit_exceeded: 1, budget_exceeded: 1, daily_cap_reached: 1,
  content_policy_violation: 2, policy_unavailable: 2,
  all_providers_failed: 4,
};
const saved: Record<string, string> = {
  hit: "We already had the answer to a similar question, so we reused it.",
  miss: "Nobody asked something similar yet. This answer is new.",
};

/** What really happened to this request, in the order it happened. */
export function AnswerStory({ result }: { result: Preview }) {
  const failedAt = result.error ? stoppedBy[result.error.code] : undefined;
  if (result.error && failedAt === undefined) return null;

  const stops: Stop[] = [
    { icon: ShieldCheck, name: "Privacy", text: "Personal data, such as phone numbers, is swapped for labels before an AI sees it." },
    { icon: Gauge, name: "Limits", text: "Your team has budget left, and is not sending too fast." },
    { icon: Hand, name: "Blocked topics", text: "The message is not about a blocked topic." },
    { icon: Archive, name: "Saved answers", text: saved[result.cache] ?? "Not used for this request." },
    { icon: Bot, name: "AI model", text: result.cache === "hit" ? "Not needed. That saves time and money."
      : result.fallback ? `The first choice failed, so ${result.model} answered instead.` : `${result.model} wrote the answer.` },
    { icon: ReceiptIndianRupee, name: "Recorded", text: result.error ? "" : `It took ${duration(result.latency_ms)} and cost ${spent(result.cost_inr)}.` },
  ];
  if (failedAt !== undefined) {
    stops.length = failedAt + 1;
    stops[failedAt] = { ...stops[failedAt], text: `Stopped here. ${result.error!.message}` };
  }
  return (
    <div className="space-y-4 border-t border-line pt-5">
      <h3 className="label">What happened to your message</h3>
      <Tracker key={result.request_id} stops={stops} stopped={failedAt !== undefined} color="green" />
    </div>
  );
}
