"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function PlatformNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  const current = (href: string) => (href === "/platform" ? path === href : path.startsWith(href));
  return (
    <nav aria-label="platform" className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:overflow-visible md:pb-0">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={current(i.href) ? "page" : undefined}
          className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm ${current(i.href) ? "bg-gray-800 font-semibold text-white" : "text-gray-300 hover:bg-gray-800/60 hover:text-white"}`}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
