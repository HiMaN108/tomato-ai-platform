"use client";
import { Database, FlaskConical, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Field, ErrorText } from "@/components/field";
import { send } from "@/lib/client-api";
import { dateTime } from "@/lib/format";
import type { Dataset, Item, Models, Prompt, Run } from "@/lib/workspace";
import { useAction } from "@/lib/use-action";

type Props = { base: string; prompts: Prompt[]; datasets: Dataset[]; runs: Run[]; models: Models; initial?: string; selected?: string };

export function Evaluations({ base, prompts, datasets, runs, models, initial, selected }: Props) {
  const router = useRouter();
  const [promptId, setPromptId] = useState(initial ?? prompts.find((p) => p.versions.length >= 2)?.id);
  const prompt = prompts.find((p) => p.id === promptId) ?? prompts[0];
  const [datasetId, setDatasetId] = useState(datasets[0]?.id ?? "");
  const dataset = datasets.find((d) => d.id === datasetId);
  const [creating, setCreating] = useState(!datasets.length);
  const { busy, run, error } = useAction();
  const alternative = models.models.find((model) => models.provider_by_model[model] !== models.provider_by_model[models.models[0]]);
  const active = runs.some((r) => r.pending > 0);

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(async () => {
      if (new Set(data.getAll("model")).size !== 2) throw new Error("Choose two different models.");
      if (new Set(data.getAll("version")).size !== 2) throw new Error("Choose two different prompt versions.");
      const created = await send<{ id: string }>("POST", `${base}/runs`, {
        prompt_id: prompt.id, dataset_id: datasetId,
        models: data.getAll("model"), versions: data.getAll("version").map(Number),
      });
      router.push(`${base}/evaluations?run=${created.id}&prompt=${prompt.id}#report`);
    });
  }

  return (
    <>
      <div className="grid items-start gap-5 lg:grid-cols-[1.2fr_1fr]">
        <form method="post" className="card space-y-4" onSubmit={start}>
          <h2 className="section-title"><FlaskConical size={18} />New comparison</h2>
          <p className="hint">Like giving two students the same exam. Two prompt versions answer the same questions on two AI models, so every question is asked four times. Saved answers and fallback are off, to keep it fair.</p>
          {!prompt ? <Link className="link" href={`${base}/prompts`}>Create a prompt to get started →</Link> : (
            <>
              <label className="label block">Prompt
                <select aria-label="Prompt" className="input" value={prompt.id} onChange={(e) => setPromptId(e.target.value)}>{prompts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              </label>
              {prompt.versions.length < 2 ? <Link className="link" href={`${base}/prompts`}>Save a second version to compare →</Link> : (
                <div className="grid gap-3 sm:grid-cols-2" key={prompt.id}>
                  {["Baseline", "Candidate"].map((label, index) => (
                    <label key={label} className="label">{label}
                      <select aria-label={label} className="input" name="version" defaultValue={prompt.versions[1 - index].version}>
                        {prompt.versions.map((v) => <option value={v.version} key={v.version}>v{v.version}{prompt.live_version === v.version && " · Live"}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                {[0, 1].map((i) => (
                  <label key={i} className="label">Model {i + 1}
                    <select aria-label={`Model ${i + 1}`} className="input" name="model" defaultValue={i ? alternative ?? models.models[i] : models.models[0]}>
                      {models.models.map((m) => <option key={m}>{m}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              {models.models.length < 2 && <p className="hint">Configure at least two models to run a comparison.</p>}
              <label className="label block">Dataset
                <select aria-label="Dataset" className="input" required value={datasetId} onChange={(e) => setDatasetId(e.target.value)}>
                  <option value="">Choose a dataset</option>
                  {datasets.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.size} examples</option>)}
                </select>
              </label>
              {dataset && <p className="hint">{4 * dataset.size} requests will use this team’s provider credits and limits. Use the same variables in both versions.</p>}
              <ErrorText>{error}</ErrorText>
              <button className="btn" disabled={!dataset || prompt.versions.length < 2 || models.models.length < 2 || busy || active}>
                {active ? "Comparison in progress…" : busy ? "Queuing…" : "Run comparison"}
              </button>
            </>
          )}
        </form>
        {creating && prompt ? <DatasetEditor key={prompt.id} prompt={prompt} base={base} cancel={datasets.length ? () => setCreating(false) : undefined} saved={(id) => {
          setDatasetId(id); setCreating(false); router.refresh();
        }} /> : (
          <section className="card space-y-4">
            <h2 className="section-title"><Database size={18} />Datasets</h2>
            <p className="hint">A dataset is the exam paper: questions with their right answers. Capital letters and extra spaces do not affect the score.</p>
            {datasets.length > 0 && <ul className="max-h-60 divide-y divide-line overflow-auto">
              {datasets.map((d) => <li key={d.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <button aria-pressed={d.id === datasetId} className="link break-all text-left aria-pressed:font-semibold" type="button" onClick={() => setDatasetId(d.id)}>{d.name}</button>
                <span className="badge shrink-0">{d.size} rows</span>
              </li>)}
            </ul>}
            {dataset && <DatasetPreview base={base} dataset={dataset} key={dataset.id} />}
            {prompt && <button className="btn-quiet" onClick={() => setCreating(true)}><Plus size={16} />New dataset</button>}
          </section>
        )}
      </div>
      {runs.length > 0 && <section className="card">
        <h2 className="section-title mb-3">Recent runs</h2>
        <div className="max-h-56 overflow-auto">
          {runs.map((r) => (
            <Link key={r.id} href={`${base}/evaluations?run=${r.id}&prompt=${r.prompt_id}#report`}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2.5 text-sm hover:bg-page ${selected === r.id ? "bg-page" : ""}`}>
              <span><strong className="font-medium">{r.prompt}</strong> · {r.dataset}<span className="ml-3 text-xs text-muted">{dateTime(r.created_at)}</span></span>
              <span className="flex items-center gap-3">
                <span className="badge">{r.pending && r.resume_at ? "Waiting for rate limit" : r.pending ? `${r.total - r.pending}/${r.total} processed` : r.cancelled_at ? "Cancelled" : r.failed ? `${r.failed} failed` : "Complete"}</span>
                <span className="link">Report ↓</span>
              </span>
            </Link>
          ))}
        </div>
      </section>}
    </>
  );
}

function DatasetPreview({ base, dataset }: { base: string; dataset: Dataset }) {
  const [items, setItems] = useState<Item[]>();
  const { busy, error, run } = useAction();
  return (
    <details className="aside" onToggle={(event) => {
      if (event.currentTarget.open && !items && !busy) {
        void run(async () => setItems(await send<Item[]>("GET", `${base}/datasets/${dataset.id}`)));
      }
    }}>
      <summary className="cursor-pointer break-words font-medium">Preview {dataset.name}</summary>
      {busy && <p role="status">Loading examples…</p>}
      <ErrorText>{error}</ErrorText>
      <ol className="mt-2 max-h-72 divide-y divide-line overflow-y-auto break-words">
        {items?.map((item, index) => (
          <li key={index} className="py-2">
            <span className="hint">Example {index + 1}</span>
            {Object.entries(item.variables).map(([field, value]) => <p key={field}>{field} · {value}</p>)}
            <p className="mt-1 font-medium">Expected · {item.expected}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}

function DatasetEditor({ prompt, base, saved, cancel }: {
  prompt: Prompt; base: string; saved: (id: string) => void; cancel?: () => void;
}) {
  const variables = prompt.versions[0].variables;
  const [rows, setRows] = useState<Item[]>([{ variables: {}, expected: "" }]);
  const [name, setName] = useState("");
  const { busy, error, run } = useAction();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const { id } = await send<{ id: string }>("POST", `${base}/datasets`, { name, items: rows });
      saved(id);
    });
  }
  function update(index: number, field: string, value: string) {
    setRows(rows.map((row, i) => i !== index ? row : field ? { ...row, variables: { ...row.variables, [field]: value } } : { ...row, expected: value }));
  }
  return (
    <form className="card space-y-4" onSubmit={submit} method="post">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title"><Database size={18} />New dataset</h2>
        {variables.length === 1 && <button type="button" className="btn-quiet" onClick={() => {
          setName("Sample support tickets");
          setRows([["My order arrived broken", "refund"], ["Where is my order?", "tracking"], ["Thank you!", "other"]]
            .map(([value, expected]) => ({ variables: { [variables[0]]: value }, expected })));
        }}>Use sample tickets</button>}
      </div>
      <p className="hint">Fields follow {prompt.name} v{prompt.versions[0].version}. Use synthetic data. Saved datasets cannot be edited.</p>
      <Field label="Dataset name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
      <div className="max-h-[28rem] space-y-3 overflow-auto">
        {rows.map((row, i) => (
          <fieldset key={i} className="aside space-y-2">
            <div className="flex items-center justify-between">
              <span className="label">Example {i + 1}</span>
              {rows.length > 1 && <button className="p-1 text-muted hover:text-brand" type="button" aria-label={`Remove example ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={16} /></button>}
            </div>
            {variables.map((key) => <Field key={key} label={key} value={row.variables[key] ?? ""} onChange={(e) => update(i, key, e.target.value)} required maxLength={4000} />)}
            <Field label="Expected answer" value={row.expected} onChange={(e) => update(i, "", e.target.value)} required maxLength={2000} />
          </fieldset>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-quiet" disabled={rows.length >= 50} onClick={() => setRows([...rows, { variables: {}, expected: "" }])}>Add example</button>
        <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save dataset"}</button>
        {cancel && <button type="button" className="btn-quiet" onClick={cancel}>Cancel</button>}
      </div>
    </form>
  );
}
