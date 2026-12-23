"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav({ home }: { home: "/admin" | "/team" }) {
  const path = usePathname();
  const activity = `${home}/activity`;
  const links = [
    { href: home, name: "Overview", active: path === home },
    { href: activity, name: "Activity", active: path.startsWith(activity) },
  ];
  return (
    <nav className="flex gap-1 text-sm">
      {links.map(({ href, name, active }) => (
        <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`rounded-md px-3 py-1.5 transition hover:bg-page ${active ? "bg-page font-medium" : "text-muted"}`}>
          {name}
        </Link>
      ))}
    </nav>
  );
}
