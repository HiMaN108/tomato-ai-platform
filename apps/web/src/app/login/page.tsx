import { redirect } from "next/navigation";
import { getUser, homeFor } from "@/lib/server-api";
import { RequestJourney } from "@/components/request-journey";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const user = await getUser();
  if (user) redirect(homeFor(user));
  return (
    <main className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-12 lg:min-h-dvh lg:grid-cols-[1fr_22rem]">
      <div className="rise lg:order-2">
        <p className="font-semibold text-brand">Tomato AI Platform</p>
        <h1 className="mb-6 mt-1 text-2xl font-semibold">Sign in</h1>
        <LoginForm />
      </div>
      <RequestJourney />
    </main>
  );
}
