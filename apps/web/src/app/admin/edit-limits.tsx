"use client";
import { useRouter } from "next/navigation";
import { useRef, type FormEvent } from "react";
import { ErrorText, Field } from "@/components/field";
import { send } from "@/lib/client-api";
import { optionalNumber } from "@/lib/format";
import type { Team } from "@/lib/types";
import { useAction } from "@/lib/use-action";

export function EditLimits({ team }: { team: Team }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const { busy, error, run } = useAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(async () => {
      await send("PATCH", `/admin/teams/${team.id}`, {
        rpm: Number(data.get("rpm")),
        budget_inr: optionalNumber(data.get("budget_inr")),
        budget_tokens: optionalNumber(data.get("budget_tokens")),
      });
      dialog.current?.close();
      router.refresh();
    });
  }

  return (
    <>
      <button type="button" className="btn-quiet" aria-label={`Edit limits of ${team.name}`} onClick={() => dialog.current?.showModal()}>Edit</button>
      <dialog ref={dialog} aria-label={`Limits of ${team.name}`} className="rise m-auto w-full max-w-sm rounded-lg border border-line bg-card p-6 text-ink backdrop:bg-ink/50">
        <form method="post" onSubmit={submit} className="space-y-4">
          <h3 className="text-lg font-semibold">Limits of {team.name}</h3>
          <Field label="Requests per minute, per key" name="rpm" type="number" min={1} max={100000} defaultValue={team.rpm} required />
          <Field label="Monthly INR budget (blank for no limit)" name="budget_inr" type="number" min={0} step="any" defaultValue={team.budget_inr ?? ""} />
          <Field label="Monthly token budget (blank for no limit)" name="budget_tokens" type="number" min={0} defaultValue={team.budget_tokens ?? ""} />
          <p className="text-sm text-muted">Changes apply to the next request.</p>
          <ErrorText>{error}</ErrorText>
          <div className="flex gap-2">
            <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
            <button type="button" className="btn-quiet" onClick={() => dialog.current?.close()}>Cancel</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
