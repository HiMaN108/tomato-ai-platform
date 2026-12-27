import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RequestJourney } from "@/components/request-journey";
import { Shell } from "@/components/shell";
import { guides, type GuideTopic } from "@/lib/guides";
import { getUser, homeFor } from "@/lib/server-api";
import { adminTasks, teamTasks, words } from "@/lib/tasks";

const teamPages: GuideTopic[] = ["playground", "prompts", "evaluations", "refunds"];

export default async function GuidePage() {
  const user = await getUser();
  if (!user) redirect("/login");
  const admin = user.role === "admin";
  const home = homeFor(user);
  const linkTo = (page: string) =>
    page === "overview" || page === "admin" || page === "team" ? home
      : page === "activity" ? `${home}/activity`
        : user.team_id ? `/workspace/${user.team_id}/${page}` : home;
  const pages: GuideTopic[] = [admin ? "admin" : "team", "activity", ...teamPages, ...(admin ? ["settings" as const] : [])];

  return (
    <Shell user={user} title="Guide">
      <p className="max-w-2xl text-muted">Every team at Tomato asks AI for help through this platform. It protects customers’ details, controls the cost, and finds another AI when one fails.</p>
      <div className="guide-band"><RequestJourney /></div>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold tracking-tight">What do you want to do?</h2>
        <div className="divide-y divide-line rounded-xl border border-line bg-card">
          {(admin ? adminTasks : teamTasks).map(({ goal, steps, page, link }, i) => (
            <details key={goal} open={i === 0} className="group px-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-medium [&::-webkit-details-marker]:hidden">
                {goal}<ChevronDown aria-hidden size={18} className="shrink-0 text-muted transition group-open:rotate-180" />
              </summary>
              <ol className="rise mb-4 list-decimal space-y-1.5 pl-5 text-sm text-muted marker:font-semibold marker:text-brand">
                {steps.map((step) => <li key={step} className="pl-1">{step}</li>)}
              </ol>
              <Link className="btn mb-5" href={linkTo(page)}>{link}</Link>
            </details>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold tracking-tight">What each page is for</h2>
        {admin && <p className="hint">Playground, Prompts, Evaluations, Refund agent and Settings belong to a team. Choose Manage next to a team to open them.</p>}
        <ul className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
          {pages.map((page) => {
            const { icon: Icon, name, purpose } = guides[page];
            return (
              <li key={page} className="flex gap-3.5">
                <Icon aria-hidden size={20} className="mt-0.5 shrink-0 text-brand" />
                <div><Link className="font-medium underline-offset-4 hover:underline" href={linkTo(page)}>{name}</Link><p className="hint mt-0.5">{purpose}</p></div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold tracking-tight">Words you will see</h2>
        <dl className="grid gap-x-10 gap-y-4 text-sm sm:grid-cols-2">
          {words.map(([word, meaning]) => <div key={word}><dt className="font-semibold">{word}</dt><dd className="mt-0.5 text-muted">{meaning}</dd></div>)}
        </dl>
      </section>
    </Shell>
  );
}
