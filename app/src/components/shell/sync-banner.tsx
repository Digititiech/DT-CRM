"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Pages that already say it in full themselves. */
const OWN = ["/", "/notifications", "/settings/numbers"];

/** Shown on every other page while a WhatsApp number is not being read: what the page shows may be old. */
export function SyncBanner({ text, action }: { text: string; action: { href: string; label: string } | null }) {
  const path = usePathname();
  if (OWN.includes(path)) return null;
  return (
    <p role="alert" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-amber-300 bg-amber-100 px-4 py-2 text-center text-sm text-amber-950 print:hidden">
      <span>{text}</span>
      {action && <Link href={action.href} className="font-semibold text-amber-950 underline">{action.label}</Link>}
    </p>
  );
}
