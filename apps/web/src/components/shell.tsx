import { cookies } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { GUIDE_COOKIE } from "@/lib/guide-cookie";
import type { GuideTopic } from "@/lib/guides";
import type { User } from "@/lib/types";
import { Nav } from "./nav";
import { PageGuide } from "./page-guide";
import { SignOut } from "./sign-out";

export async function Shell({ user, title, children, teamId, subtitle, guide }: {
  user: User; title: string; children: ReactNode; teamId?: string; subtitle?: string; guide?: GuideTopic;
}) {
  const guideOpen = (await cookies()).get(GUIDE_COOKIE)?.value !== "hidden";
  const home = user.role === "admin" ? "/admin" : "/team";
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:p-3">Skip to content</a>
      {process.env.OFFLINE_QA === "true" && <div className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-950">Local QA · Simulated providers · No API charges</div>}
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Link href={home} className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            <span aria-hidden className="size-8 bg-contain" style={{backgroundImage: "url(/icon.svg)"}} />
            Tomato AI
          </Link>
          <div className="flex min-w-0 items-center gap-3 text-sm">
            <span className="hidden max-w-60 truncate text-muted sm:block">{user.email}</span>
            <span className="badge capitalize">{user.role === "admin" ? "Admin" : "Team"}</span>
            <SignOut />
          </div>
        </div>
        <Nav home={home} teamId={teamId ?? user.team_id ?? undefined} />
      </header>
      <main id="main" className="rise mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          {subtitle && <p className="mb-1 text-sm font-medium text-muted">{subtitle}</p>}
          <h1 className="text-[1.7rem] leading-tight font-semibold tracking-tight">{title}</h1>
        </div>
        {guide && <PageGuide key={guide} topic={guide} startOpen={guideOpen} />}
        {children}
      </main>
    </>
  );
}
