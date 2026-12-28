"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HelpLink } from "@/components/help/help-link";

export function PlatformNav({ items, help }: { items: { href: string; label: string }[]; help: string }) {
  const path = usePathname();
  const current = (href: string) => (href === "/platform" ? path === href : path.startsWith(href));
  return (
    <nav aria-label="platform" className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:overflow-visible md:pb-0">
      {items.map((i) =>
        i.href === "/platform/house" ? (
          // A plain link: this address creates/enters the platform CRM, so it must never be prefetched.
          <a key={i.href} href={i.href} className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-teal-500/15 px-3 py-2 text-sm font-semibold text-teal-200 hover:bg-teal-500/25">
            {i.label}
          </a>
        ) : (
        <Link
          key={i.href}
          href={i.href}
          aria-current={current(i.href) ? "page" : undefined}
          className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm ${current(i.href) ? "bg-gray-800 font-semibold text-white" : "text-gray-300 hover:bg-gray-800/60 hover:text-white"}`}
        >
          {i.label}
        </Link>
        ),
      )}
      <HelpLink label={help} text icon={false} className="whitespace-nowrap rounded-lg px-3 py-2 text-sm text-gray-300 hover:bg-gray-800/60 hover:text-white" />
    </nav>
  );
}
