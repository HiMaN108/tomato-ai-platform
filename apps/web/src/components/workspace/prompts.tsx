"use client";
import { BookOpenText, History, Plus, Send } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ErrorText, Field } from "@/components/field";
import { CopyButton } from "@/components/copy-button";
import { send } from "@/lib/client-api";
import { dateTime } from "@/lib/format";
import type { Prompt, Version } from "@/lib/workspace";
import { useAction } from "@/lib/use-action";

const example = {
  name: "ticket-intent",
  instructions: "Classify the support ticket. Reply with exactly one label: refund or other.",
  template: "{{ticket}}",
};

export function Prompts({ base, prompts, initial }: { base: string; prompts: Prompt[]; initial?: string }) {
  const [id, setId] = useState(prompts.find((p) => p.id === initial)?.id ?? prompts[0]?.id ?? "");
  const [notice, setNotice] = useState("");
  const prompt = prompts.find((p) => p.id === id);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="label min-w-0 sm:w-80">Saved prompts
          <select className="input" value={id} onChange={(event) => { setId(event.target.value); setNotice(""); }}>
            <option value="">New prompt</option>
            {prompts.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.live_version ? `Live v${p.live_version}` : "Draft"}</option>)}
          </select>
        </label>
        {prompt && <button type="button" className="btn-quiet" onClick={() => { setId(""); setNotice(""); }}><Plus size={16} />New prompt</button>}
      </div>
      {notice && <p role="status" className="success">{notice}</p>}
      <Editor key={`${id}/${prompt?.versions.length}`} base={base} prompt={prompt}
        saved={(next, message) => { setId(next); setNotice(message); }} />
    </>
  );
}

function Editor({ base, prompt, saved }: { base: string; prompt?: Prompt; saved: (id: string, message: string) => void }) {
  const router = useRouter();
  const newest = prompt?.versions[0];
  const [name, setName] = useState(prompt?.name ?? "");
  const [instructions, setInstructions] = useState(newest?.instructions ?? "");
  const [template, setTemplate] = useState(newest?.template ?? "");
  const [selection, setSelection] = useState(newest?.version);
  const version = prompt?.versions.find((v) => v.version === selection);
  const { busy, error, run } = useAction();
  const promote = useAction();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const created = await send<{ prompt_id: string; version: number }>("POST", `${base}/prompts`, {
        name, base_version: newest?.version ?? 0, instructions, template,
      });
      saved(created.prompt_id, `Saved ${name} v${created.version}. Promote it when you want it to serve live requests.`);
      router.refresh();
    });
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.2fr_1fr]">
      <form className="card space-y-4" onSubmit={save} method="post">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-title"><BookOpenText size={18} />{prompt ? `Draft v${(newest?.version ?? 0) + 1}` : "Create a prompt"}</h2>
          {!prompt && <button className="btn-quiet" type="button" onClick={() => {
            setName(example.name); setInstructions(example.instructions); setTemplate(example.template);
          }}>Use example</button>}
        </div>
        <Field label="Prompt name" maxLength={64} value={name} readOnly={!!prompt} onChange={(e) => setName(e.target.value)} required placeholder="ticket-intent" />
        <label className="label block">System instructions
          <textarea aria-label="System instructions" className="input" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={4000} rows={4} placeholder={example.instructions} />
          <span className="hint mt-1.5 block font-normal">Rules the AI must always follow, like a job description.</span>
        </label>
        <label className="label block">User template
          <textarea aria-label="User template" className="input font-mono" value={template} onChange={(e) => setTemplate(e.target.value)} maxLength={8000} required rows={5} placeholder="Classify this ticket: {{ticket}}" />
          <span className="hint mt-1.5 block font-normal">The message your app sends. <code>{"{{ticket}}"}</code> is a blank that your app fills in each time, such as with a customer’s complaint.</span>
        </label>
        <p className="hint">Do not put customer details here. A saved version never changes, so you can always go back to it.</p>
        <ErrorText>{error}</ErrorText>
        <button className="btn" disabled={busy || (newest?.instructions === instructions && newest?.template === template)}>
          {busy ? "Saving…" : `Save v${(newest?.version ?? 0) + 1}`}
        </button>
      </form>
      <section className="card space-y-4">
        <h2 className="section-title"><History size={18} />Version history</h2>
        {!prompt || !version ? <p className="aside text-muted">Save the first version to test it in the playground. Save a second version to compare the two on the same dataset.</p> : (
          <>
            <label className="label block">Inspect version
              <select aria-label="Inspect version" className="input" value={selection} onChange={(e) => setSelection(Number(e.target.value))}>
                {prompt.versions.map((v) => <option value={v.version} key={v.version}>v{v.version}{prompt.live_version === v.version ? " · Live" : ""} · {dateTime(v.created_at)}</option>)}
              </select>
            </label>
            <VersionDetails version={version} />
            <div className="flex flex-wrap items-center gap-2">
              {version.version === prompt.live_version ? <span className="success">v{version.version} is live</span> : (
                <button className="btn" disabled={promote.busy} onClick={() => void promote.run(async () => {
                  await send("POST", `${base}/prompts/${prompt.id}/promote`, { version: version.version });
                  saved(prompt.id, `${prompt.name} v${version.version} is now live.`);
                  router.refresh();
                })}><Send size={14} />Promote v{version.version}</button>
              )}
              <button className="btn-quiet" onClick={() => { setTemplate(version.template); setInstructions(version.instructions); }}>Copy into draft</button>
            </div>
            <ErrorText>{promote.error}</ErrorText>
            <p className="hint">Live means your apps are using it now. Promoting a version makes it live straight away. To undo, promote the older one.</p>
            <div className="flex flex-wrap gap-5">
              <Link className="link" href={`${base}/playground?prompt=${prompt.id}`}>Try in playground →</Link>
              {prompt.versions.length > 1 && <Link className="link" href={`${base}/evaluations?prompt=${prompt.id}`}>Compare versions →</Link>}
            </div>
            {prompt.live_version && <RequestExample prompt={prompt} />}
            {prompt.history && (
              <details className="border-t border-line pt-4 text-sm">
                <summary className="cursor-pointer font-medium">Recent promotions</summary>
                {prompt.history.map((h) => <p className="mt-2 text-muted" key={h.id}>v{h.version} · {dateTime(h.created_at)}</p>)}
              </details>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function VersionDetails({ version }: { version: Version }) {
  return (
    <div className="aside space-y-3">
      {version.instructions && <p className="whitespace-pre-wrap">{version.instructions}</p>}
      <p className="font-mono whitespace-pre-wrap">{version.template}</p>
      <p className="text-xs text-muted">Variables · {version.variables.join(", ") || "None"}</p>
    </div>
  );
}

function RequestExample({ prompt }: { prompt: Prompt }) {
  const version = prompt.versions.find((v) => v.version === prompt.live_version);
  const variables = Object.fromEntries((version?.variables ?? []).map((k) => [k, "your value"]));
  const sample = JSON.stringify({ model: "auto", prompt: { name: prompt.name, variables } }, null, 2);
  return (
    <details className="border-t border-line pt-4 text-sm">
      <summary className="cursor-pointer font-medium">Call the live version</summary>
      <p className="hint my-2">Send this body with your team key to <code>POST /v1/chat/completions</code>.</p>
      <pre className="aside mb-2 overflow-auto text-xs">{sample}</pre>
      <CopyButton className="btn-quiet" label="Copy JSON" text={sample} />
    </details>
  );
}
