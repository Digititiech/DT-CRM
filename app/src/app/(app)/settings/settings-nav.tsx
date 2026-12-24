"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function SettingsNav({ title, groups }: { title: string; groups: { title: string; links: { href: string; label: string }[] }[] }) {
  const path = usePathname();
  const active = (href: string) => (href === "/settings" ? path === "/settings" : path.startsWith(href));
  return (
    <aside aria-label={title} className="shrink-0 border-b border-line bg-surface px-4 py-5 md:w-[240px] md:border-b-0 md:border-e">
      <h1 className="mb-4 px-2 text-xl font-bold">{title}</h1>
      <nav className="flex gap-1 overflow-x-auto md:flex-col">
        {groups.map((g) => (
          <div key={g.title} className="flex gap-1 md:mb-3 md:flex-col">
            <div className="hidden px-2 pb-1 text-xs font-semibold text-subtle md:block">{g.title}</div>
            {g.links.map((l) => (
              <Link key={l.href} href={l.href} aria-current={active(l.href) ? "page" : undefined} className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm ${active(l.href) ? "bg-[#F0FDFA] font-semibold text-brand-dark" : "text-gray-700 hover:bg-background"}`}>
                {l.label}
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
