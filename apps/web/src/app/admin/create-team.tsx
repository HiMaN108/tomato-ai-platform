"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ErrorText, Field } from "@/components/field";
import { send } from "@/lib/client-api";
import type { Team } from "@/lib/types";
import { useAction } from "@/lib/use-action";

const optionalNumber = (value: FormDataEntryValue | null) => (value ? Number(value) : null);

export function CreateTeam() {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [created, setCreated] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setCreated(null);
    void run(async () => {
      const team = await send<Team>("POST", "/admin/teams", {
        name: data.get("name"),
        rpm: Number(data.get("rpm")),
        budget_inr: optionalNumber(data.get("budget_inr")),
        budget_tokens: optionalNumber(data.get("budget_tokens")),
        email: data.get("email"),
        password: data.get("password"),
      });
      form.reset();
      setCreated(team.name);
      router.refresh();
    });
  }

  return (
    <form method="post" onSubmit={submit} className="card space-y-4">
      <h2 className="font-semibold">Create a team</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Team name" name="name" minLength={2} maxLength={80} required />
        <Field label="Requests per minute, per key" topic="rpm" name="rpm" type="number" min={1} max={100000} defaultValue={60} required />
        <Field label="INR budget (blank for no limit)" topic="budgetInr" name="budget_inr" type="number" min={0} step="any" />
        <Field label="Token budget (blank for no limit)" topic="budgetTokens" name="budget_tokens" type="number" min={0} />
        <Field label="Team login email" topic="teamEmail" name="email" type="email" autoComplete="off" required />
        <Field label="Team login password (10+ characters)" topic="teamPassword" name="password" type="password" minLength={10} autoComplete="new-password" required />
      </div>
      <ErrorText>{error}</ErrorText>
      {created && <p role="status" className="rise text-sm font-medium">{created} was created ✓</p>}
      <button className="btn" disabled={busy}>{busy ? "Creating…" : "Create team"}</button>
    </form>
  );
}
