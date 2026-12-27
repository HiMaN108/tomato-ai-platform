"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CopyButton } from "@/components/copy-button";
import { HelpTip } from "@/components/help-tip";
import { ErrorText, Field } from "@/components/field";
import { send } from "@/lib/client-api";
import { day } from "@/lib/format";
import type { ApiKey } from "@/lib/types";
import { useAction } from "@/lib/use-action";

export function ApiKeys({ keys, endpoint = "/team/keys" }: { keys: ApiKey[]; endpoint?: string }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const [newKey, setNewKey] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = new FormData(form).get("name");
    void run(async () => {
      const { api_key } = await send<{ api_key: string }>("POST", endpoint, { name });
      form.reset();
      setNewKey(api_key);
      router.refresh();
    });
  }

  const revoke = (id: string) =>
    run(async () => {
      await send("DELETE", `${endpoint}/${id}`);
      setConfirming(null);
      router.refresh();
    });

  return (
    <section className="card space-y-4">
      <h2 className="font-semibold">API keys<HelpTip topic="apiKeys" label="API keys" /></h2>
      <form method="post" onSubmit={create} className="flex flex-wrap items-end gap-3">
        <Field label="Key name" topic="keyName" name="name" maxLength={60} placeholder="e.g. production" required />
        <button className="btn" disabled={busy}>Create key</button>
      </form>
      <ErrorText>{error}</ErrorText>
      {newKey && (
        <div role="status" className="rise space-y-3 rounded-md border border-brand p-4 text-sm">
          <p className="font-medium">Copy this key now. It will not be shown again.</p>
          <code className="block break-all font-mono">{newKey}</code>
          <div className="flex gap-2">
            <CopyButton key={newKey} text={newKey} />
            <button className="btn-quiet" onClick={() => setNewKey(null)}>Done</button>
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="table stacked">
          <thead><tr><th>Name</th><th>Key<HelpTip topic="keyPrefix" label="Key" /></th><th>Created</th><th>Status<HelpTip topic="keyStatus" label="Status" /></th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key.id}>
                <td data-label="Name" className="font-medium">{key.name}</td>
                <td data-label="Key" className="font-mono">{key.prefix}…</td>
                <td data-label="Created">{day(key.created_at)}</td>
                <td data-label="Status">{key.revoked_at ? "Revoked" : "Active"}</td>
                <td data-label="" className="space-x-2 text-right">
                  {!key.revoked_at && confirming !== key.id && (
                    <button className="btn-quiet" onClick={() => setConfirming(key.id)}>Revoke</button>
                  )}
                  {!key.revoked_at && confirming === key.id && (
                    <>
                      <button className="btn-quiet" onClick={() => setConfirming(null)}>Keep</button>
                      <button className="btn" disabled={busy} onClick={() => void revoke(key.id)}>Revoke for good</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {keys.length === 0 && <p className="p-3 text-sm text-muted">No keys yet. Create one to call the gateway.</p>}
      </div>
    </section>
  );
}
