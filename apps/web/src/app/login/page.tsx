import { redirect } from "next/navigation";
import { getUser, homeFor } from "@/lib/server-api";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const user = await getUser();
  if (user) redirect(homeFor(user));
  return (
    <main className="mx-auto max-w-sm px-5 py-24">
      <p className="font-semibold text-brand">Tomato AI Platform</p>
      <h1 className="mb-6 mt-1 text-2xl font-semibold">Sign in</h1>
      <LoginForm />
    </main>
  );
}
