import type { ReactNode } from "react";
import type { User } from "@/lib/types";
import { Nav } from "./nav";
import { SignOut } from "./sign-out";

export function Shell({ user, title, children }: { user: User; title: string; children: ReactNode }) {
  return (
    <>
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="font-semibold text-brand">Tomato AI Platform</span>
            <Nav home={user.role === "admin" ? "/admin" : "/team"} />
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-muted">{user.email}</span>
            <SignOut />
          </div>
        </div>
      </header>
      <main className="rise mx-auto max-w-5xl space-y-6 px-5 py-8">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {children}
      </main>
    </>
  );
}
