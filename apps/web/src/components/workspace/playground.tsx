"use client";
import { ArrowUpRight, Braces, MessageSquareText, Play } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ErrorText, Field } from "@/components/field";
import { send } from "@/lib/client-api";
import { count, duration, spent } from "@/lib/format";
import type { Models, Preview, Prompt, Workspace } from "@/lib/workspace";
import { useAction } from "@/lib/use-action";

const examples = [
  ["Question", "What is the capital of France?"],
  ["Paraphrase", "What's the capital city of France?"],
  ["Redaction", "Repeat this text exactly: contact 9876543210 or asha.test@example.com"],
];

export function Playground({ base, activity, models, prompts, initial }: Workspace & { models: Models; prompts: Prompt[]; initial?: string }) {
  const [input, setInput] = useState(examples[0][1]);
  const [selected, setSelected] = useState(prompts.find((p) => p.id === initial)?.id ?? "");
  const [version, setVersion] = useState("");
  const [result, setResult] = useState<Preview | null>(null);
  const { busy, error, run } = useAction();
  const prompt = prompts.find((p) => p.id === selected);
  const current = prompt?.versions.find((v) => v.version === Number(version || prompt.live_version));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setResult(null);
    void run(async () => {
      setResult(await send<Preview>("POST", `${base}/playground`, {
        model: form.get("model"), cache: form.has("cache"), fail_provider: form.get("fail_provider") || undefined,
        ...(prompt ? { prompt: {
          name: prompt.name, version: version ? Number(version) : undefined,
          variables: Object.fromEntries((current?.variables ?? []).map((key) => [key, form.get(`var-${key}`)])),
        } } : { message: input }),
      }));
    });
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <form method="post" onSubmit={submit} onChange={() => setResult(null)} className="card">
        <fieldset disabled={busy} className="min-w-0 space-y-4">
        <h2 className="section-title"><Braces size={18} />Request</h2>
        {models.experiment && <p className="aside">{models.experiment.mode === "shadow" ? "Shadow sampling" : "A/B routing"} is on for {models.experiment.sample_percent}% of eligible Auto requests. {models.experiment.mode === "shadow" ? "A second model may be billed." : "The candidate may answer."}</p>}
        <label className="label block">Model or routing policy
          <select aria-label="Model or routing policy" className="input" name="model">
            <option value="auto">Auto · Team policy</option>
            <option value="cheapest">Cheapest</option>
            <option value="fastest">Fastest</option>
            <option value="best_quality">Best quality</option>
            {models.models.map((model) => <option key={model}>{model}</option>)}
          </select>
        </label>
        <label className="label block">Input
          <select aria-label="Input" className="input" value={selected} onChange={(e) => { setSelected(e.target.value); setVersion(""); }}>
            <option value="">Write a message</option>
            {prompts.map((p) => <option value={p.id} key={p.id}>{p.name}</option>)}
          </select>
        </label>
        {prompt ? (
          <>
            <label className="label block">Version
              <select aria-label="Version" className="input" value={version} onChange={(e) => setVersion(e.target.value)}>
                <option value="">{prompt.live_version ? `Live · v${prompt.live_version}` : "Choose a draft"}</option>
                {prompt.versions.map((v) => <option key={v.version} value={v.version}>v{v.version}</option>)}
              </select>
            </label>
            {current && <p className="aside whitespace-pre-wrap">{current.template}</p>}
            {current?.variables.map((v) => <Field key={v} name={`var-${v}`} label={v} maxLength={4000} required />)}
          </>
        ) : (
          <>
            <label className="label block">Message
              <textarea aria-label="Message" className="input" rows={5} value={input} maxLength={8000} onChange={(e) => setInput(e.target.value)} required />
            </label>
            <div className="flex flex-wrap gap-2">
              {examples.map(([label, value]) => <button type="button" className="btn-quiet" key={label} onClick={() => { setResult(null); setInput(value); }}>{label}</button>)}
            </div>
          </>
        )}
        <label className="label block">Simulate a provider failure
          <select aria-label="Simulate a provider failure" name="fail_provider" className="input">
            <option value="">None</option>
            {models.providers.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="label flex items-center gap-2">
          <input type="checkbox" name="cache" disabled={!models.cache_available} defaultChecked={models.cache_available} />
          {models.cache_available ? "Allow cached answers" : "Cache unavailable or disabled"}
        </label>
        <p className="hint">Temperature is 0. Each request counts toward this team’s limits and can incur provider charges.</p>
        <ErrorText>{error}</ErrorText>
        <button className="btn" disabled={busy || Boolean(prompt && !current)}><Play size={15} />{busy ? "Sending…" : "Send request"}</button>
        </fieldset>
      </form>
      <section className="card space-y-5" aria-live="polite">
        <h2 className="section-title"><MessageSquareText size={18} />Response</h2>
        {result ? (
          <>
            {result.error ? <p role="alert" className="aside text-brand-dark">{result.error.message}<br /><code className="text-xs">{result.error.code}</code></p> : (
              <>
                <p className="aside whitespace-pre-wrap">{result.content || "No text returned"}</p>
                <dl className="grid grid-cols-2 gap-4 text-sm">
                  {[["Provider", result.provider], ["Model", result.model], ["Cache", result.cache], ["Fallback", result.fallback ? "Yes" : "No"], ["Tokens", count(result.usage.total_tokens)], ["Time", duration(result.latency_ms)], ["Cost", spent(result.cost_inr)]].map(([label, value]) => (
                    <div key={label}><dt className="text-muted">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>
                  ))}
                </dl>
              </>
            )}
            <Link className="link inline-flex items-center gap-1" href={`${activity}/${result.request_id}`}>View request trace <ArrowUpRight size={16} /></Link>
          </>
        ) : <p className="aside text-muted">{busy ? "Waiting for the gateway…" : "Send a request to see the answer, provider, token count and cost. Try a question, then its paraphrase to check the cache."}</p>}
      </section>
    </div>
  );
}
