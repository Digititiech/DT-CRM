"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** The finance section's tab bar (active tab from the address). */
export function FinanceTabs({ tabs }: { tabs: { href: string; label: string }[] }) {
  const path = usePathname();
  const active = (href: string) => (href === "/finance" ? path === "/finance" : path.startsWith(href));
  return (
    <nav aria-label="finance" className="-mx-1 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={active(t.href) ? "page" : undefined} className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm ${active(t.href) ? "border-brand font-semibold text-brand" : "border-transparent text-gray-600 hover:text-ink"}`}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
