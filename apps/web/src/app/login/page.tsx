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
        <p className="mb-5 flex items-center gap-2 text-lg font-semibold tracking-tight"><span aria-hidden className="size-8 bg-contain" style={{backgroundImage:"url(/icon.svg)"}} />Tomato AI Platform</p>
        <h1 className="mb-4 mt-1 text-2xl font-semibold tracking-tight">Sign in</h1>
        <LoginForm />
      </div>
      <RequestJourney />
    </main>
  );
}
