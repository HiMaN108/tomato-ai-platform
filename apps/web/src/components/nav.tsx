"use client";
import { Activity, BookOpenText, CircleHelp, FlaskConical, LayoutGrid, MessagesSquare, ReceiptIndianRupee, Settings2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav({ home, teamId }: { home: "/admin" | "/team"; teamId?: string }) {
  const path = usePathname();
  const workspace = `/workspace/${teamId}`;
  const links = [
    { href: home, name: "Overview", icon: LayoutGrid },
    { href: `${home}/activity`, name: "Activity", icon: Activity },
    ...(teamId ? [
      { href: `${workspace}/playground`, name: "Playground", icon: MessagesSquare },
      { href: `${workspace}/prompts`, name: "Prompts", icon: BookOpenText },
      { href: `${workspace}/evaluations`, name: "Evaluations", icon: FlaskConical },
      { href: `${workspace}/refunds`, name: "Refund agent", icon: ReceiptIndianRupee },
      ...(home === "/admin" ? [{ href: `${workspace}/settings`, name: "Settings", icon: Settings2 }] : []),
    ] : []),
    { href: "/guide", name: "Guide", icon: CircleHelp },
  ];
  return (
    <nav aria-label="Main" className="mx-auto flex max-w-6xl flex-wrap gap-x-1 px-3 text-sm sm:gap-x-2 sm:px-5">
      {links.map(({ href, name, icon: Icon }) => {
        const active = path === href || (href !== home && path.startsWith(href + "/"));
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`flex items-center gap-1.5 border-b-2 px-2 py-2.5 transition sm:px-3 ${active ? "border-brand font-semibold text-brand" : "border-transparent text-muted hover:text-ink"}`}>
            <Icon size={16} aria-hidden />{name}
          </Link>
        );
      })}
    </nav>
  );
}
