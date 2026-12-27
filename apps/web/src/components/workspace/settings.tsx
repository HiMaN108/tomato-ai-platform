"use client";
import { ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ErrorText, Field } from "@/components/field";
import { send } from "@/lib/client-api";
import type { Team } from "@/lib/types";
import { useAction } from "@/lib/use-action";

export function Settings({ team }: { team: Team }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [saved, setSaved] = useState(false);
  const [enabled, setEnabled] = useState(team.cache_enabled);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const topics = String(data.get("topics")).split(/[,\n]/).map((t) => t.trim()).filter(Boolean);
    void run(async () => {
      await send("PATCH", `/admin/teams/${team.id}`, {
        blocked_topics: topics, cache_enabled: enabled,
        cache_ttl_seconds: Number(data.get("ttl") ?? team.cache_ttl_seconds),
        cache_threshold: Number(data.get("threshold") ?? team.cache_threshold),
      });
      setSaved(true);
      router.refresh();
    });
  }
  return (
    <form className="card space-y-5" method="post" onSubmit={save} onChange={() => setSaved(false)}>
      <h2 className="section-title"><ShieldCheck size={19} />Gateway policies</h2>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <label className="label" htmlFor="topics">Blocked topics</label>
          <textarea className="input" name="topics" id="topics" rows={3} maxLength={1620} defaultValue={team.blocked_topics.join(", ")} placeholder="e.g. politics, gambling" />
          <p className="hint">The AI refuses messages about these topics. Separate up to 20 with commas. If a message does not contain the exact words, a quick AI check reads its meaning, which adds a small cost. Personal data is always hidden.</p>
        </div>
        <div className="space-y-3">
          <label className="label flex items-center gap-2"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />Reuse saved answers (semantic cache)</label>
          <fieldset className="grid gap-3 sm:grid-cols-2 disabled:opacity-60" disabled={!enabled}>
            <Field topic="threshold" label="Minimum similarity" name="threshold" type="number" step="any" min={0.8} max={1} defaultValue={team.cache_threshold} required />
            <Field topic="ttl" label="Lifetime in seconds" name="ttl" type="number" min={1} max={604800} defaultValue={team.cache_ttl_seconds} required />
          </fieldset>
          <p className="hint">When two customers ask the same thing in different words, the second gets the saved answer. It is faster and avoids paying twice. Questions with personal data are never saved. Saving this form clears the team’s old answers.</p>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save policies"}</button>
        {saved && <p role="status" className="success">Policies saved for {team.name}.</p>}
      </div>
    </form>
  );
}
