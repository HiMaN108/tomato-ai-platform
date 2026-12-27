"use client";
import { CheckCircle2, ReceiptIndianRupee, Route } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ErrorText } from "@/components/field";
import { send } from "@/lib/client-api";
import { inr, spent } from "@/lib/format";
import type { Order, Resolution, Workspace } from "@/lib/workspace";
import { useAction } from "@/lib/use-action";

/** The agent's tools, in plain words. */
const toolNames: Record<string, string> = { get_order: "Looked up the order", issue_refund: "Recorded the refund" };

export function RefundAgent({ base, activity, orders }: Workspace & { orders: Order[] }) {
  const router = useRouter();
  const [id, setId] = useState(orders[0]?.order_id);
  const [approved, setApproved] = useState(false);
  const [result, setResult] = useState<Resolution | null>(null);
  const { busy, error, run } = useAction();
  const selected = orders.find((o) => o.order_id === id);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get("reason");
    setResult(null);
    void run(async () => {
      const resolution = await send<Resolution>("POST", `${base}/refunds`, { order_id: id, reason, approve: approved });
      setResult(resolution);
      setApproved(false);
      router.refresh();
    });
  }

  return (
    <>
      <p className="hint">These are sample orders, and each can be refunded once. No money moves, but each AI step counts toward your budget.</p>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <form className="card space-y-5" method="post" onSubmit={submit}>
          <fieldset className="space-y-2" disabled={busy}>
            <legend className="section-title mb-2"><ReceiptIndianRupee size={19} />Choose an order</legend>
            {orders.map((order) => (
              <label key={order.order_id} className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-3 text-sm ${order.order_id === id ? "border-brand bg-red-50/60" : "border-line hover:bg-page"}`}>
                <input type="radio" name="order" value={order.order_id} checked={order.order_id === id} onChange={() => { setId(order.order_id); setApproved(false); setResult(null); }} />
                <span className="min-w-0 flex-1">
                  <strong className="font-medium">{order.item}</strong>
                  <span className="mt-1 block text-xs text-muted">{order.order_id} · {order.refunded ? "Refunded" : order.status === "delivered" ? `Delivered ${order.age_hours}h ago` : "In transit"}</span>
                </span>
                <span className="font-medium tabular-nums">{inr(order.amount_inr)}</span>
              </label>
            ))}
          </fieldset>
          <label className="label block">Customer issue
            <select name="reason" className="input" disabled={busy} onChange={() => { setApproved(false); setResult(null); }}>
              <option value="damaged">Damaged packaging</option>
              <option value="cold">Food arrived cold</option>
              <option value="missing item">Missing item</option>
              <option value="wrong item">Wrong item</option>
            </select>
          </label>
          {selected?.eligible && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" disabled={busy} checked={approved} className="mt-0.5 shrink-0" onChange={(e) => setApproved(e.target.checked)} />
              Approve a {inr(selected.amount_inr)} mock refund for {id}
            </label>
          )}
          <ErrorText>{error}</ErrorText>
          <button type="submit" className="btn" disabled={!selected || busy}>{busy ? "Resolving…" : approved ? "Run and record refund" : "Check eligibility"}</button>
        </form>
        <section aria-live="polite" className="card space-y-5">
          <h2 className="section-title"><Route size={19} />Resolution</h2>
          {result ? (
            <>
              <div className="aside space-y-2">
                <h3 className="flex items-center gap-2 font-semibold">{result.order.refunded && <CheckCircle2 className="text-emerald-700" size={17} />}{result.order.order_id} · {inr(result.order.amount_inr)}</h3>
                <p>{result.decision}</p>
                {result.order.refund_id && <p className="text-xs text-muted">Receipt <code className="break-all">{result.order.refund_id}</code></p>}
              </div>
              <ErrorText>{result.error ?? null}</ErrorText>
              {result.reply && <div><h3 className="label">Suggested reply</h3><p className="hint mt-2 whitespace-pre-wrap">{result.reply}</p></div>}
              <h3 className="label border-t border-line pt-4">What the AI did, step by step</h3>
              <ol className="space-y-4">
                {result.steps.map((step, i) => (
                  <li key={step.request_id} className="text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">{i + 1}. {step.tool ? <>{toolNames[step.tool] ?? "Used a tool"} <code className="text-xs font-normal text-muted">{step.tool}</code></> : "Wrote the reply"}</span>
                      <Link className="link" href={`${activity}/${step.request_id}`}>Trace {i + 1} ↗</Link>
                    </div>
                    <p className="mt-1 text-muted">{step.detail}</p>
                    {step.model && <p className="mt-1 text-xs text-muted">{step.model} · {spent(step.cost_inr ?? 0)}</p>}
                  </li>
                ))}
              </ol>
            </>
          ) : <p className="aside text-muted">{busy ? "Looking up the order through the gateway…" : "Choose an order, then check whether it qualifies. The AI’s decision, and every step it took, appear here."}</p>}
        </section>
      </div>
    </>
  );
}
