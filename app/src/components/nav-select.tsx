"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";

/** A row of tabs as one list on phones, where many tabs would fill the screen or slide off it. */
export function NavSelect({ label, value, options, className = "" }: { label: string; value: string; options: { href: string; label: string }[]; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select aria-label={label} value={value} disabled={pending} onChange={(e) => start(() => router.push(e.target.value))} className={`h-11 w-full min-w-0 rounded-[10px] border border-line bg-surface px-3 text-sm font-semibold disabled:opacity-60 ${className}`}>
      {options.map((o) => <option key={o.href} value={o.href}>{o.label}</option>)}
    </select>
  );
}
