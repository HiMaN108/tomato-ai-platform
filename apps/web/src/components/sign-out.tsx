"use client";
import { send } from "@/lib/client-api";
import { useAction } from "@/lib/use-action";
import { ErrorText } from "./field";

export function SignOut() {
  const { busy, error, run } = useAction();
  const signOut = () =>
    run(async () => {
      await send("POST", "/auth/logout");
      // A full page load, so no signed-in page stays in memory.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    });
  return (
    <>
      <ErrorText>{error}</ErrorText>
      <button className="btn-quiet" onClick={signOut} disabled={busy}>Sign out</button>
    </>
  );
}
