"use client";
import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";

/**
 * The customers filter row without an "apply" button: a choice applies at once,
 * typing applies a moment after the last key. Keeps the URL as the source of truth.
 */
export function AutoFilter({ children, className }: { children: React.ReactNode; className?: string }) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, start] = useTransition();
  const go = () => {
    const f = form.current;
    if (!f) return;
    const p = new URLSearchParams();
    for (const [k, v] of new FormData(f)) if (typeof v === "string" && v.trim()) p.set(k, v.trim());
    start(() => router.replace(`/contacts${p.size ? `?${p}` : ""}`, { scroll: false }));
  };
  return (
    <form
      ref={form}
      role="search"
      aria-busy={pending}
      className={`${className ?? ""} ${pending ? "opacity-80" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
      onChange={(e) => {
        if (timer.current) clearTimeout(timer.current);
        const typing = (e.target as HTMLElement).tagName === "INPUT";
        timer.current = setTimeout(go, typing ? 350 : 0);
      }}
    >
      {children}
    </form>
  );
}
