"use client";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { ErrorText, Field } from "@/components/field";
import { send } from "@/lib/client-api";
import { useAction } from "@/lib/use-action";

export function LoginForm() {
  const router = useRouter();
  const { busy, error, run } = useAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(event.currentTarget));
    void run(async () => {
      await send("POST", "/auth/login", { email, password });
      router.replace("/"); // the home page picks the right dashboard
    });
  }

  return (
    // method="post" keeps the password out of the URL if JavaScript has not loaded yet.
    <form method="post" onSubmit={submit} className="card space-y-4">
      <Field label="Email" name="email" type="email" autoComplete="username" required />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      <ErrorText>{error}</ErrorText>
      <button className="btn w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
