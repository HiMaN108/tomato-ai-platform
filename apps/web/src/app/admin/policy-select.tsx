"use client";
import { useRouter } from "next/navigation";
import { ErrorText } from "@/components/field";
import { send } from "@/lib/client-api";
import { policyNames } from "@/lib/format";
import type { Team } from "@/lib/types";
import { useAction } from "@/lib/use-action";

export function PolicySelect({ team }: { team: Team }) {
  const router = useRouter();
  const { busy, error, run } = useAction();
  const change = (routing_policy: string) =>
    run(async () => {
      await send("PATCH", `/admin/teams/${team.id}`, { routing_policy });
      router.refresh();
    });
  return (
    <>
      <select
        aria-label={`AI choice for ${team.name}`}
        className="input min-w-32 py-1.5"
        value={team.routing_policy}
        disabled={busy}
        onChange={(event) => void change(event.target.value)}
      >
        {Object.entries(policyNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </select>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
