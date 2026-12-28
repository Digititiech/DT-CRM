"use client";
import { useEffect, useRef, useTransition } from "react";
import { Icon } from "@/components/icons";
import type { MyCompany } from "@/lib/session";
import { openMyCompanyAction } from "@/lib/my-company-actions";

/** The company name at the top of the page, for people who work in several: opens another of theirs. */
export function CompanySwitcher({ list, current, name, label }: { list: MyCompany[]; current: string | null; name: string | null; label: string }) {
  const box = useRef<HTMLDetailsElement>(null);
  const [pending, start] = useTransition();
  // A full page load, never a soft one: nothing of the previous company may stay on screen or in the page cache.
  const open = (id: string) =>
    start(async () => {
      await openMyCompanyAction(id).catch(() => undefined);
      window.location.assign("/");
      await new Promise(() => undefined);
    });
  useEffect(() => {
    const close = (e: Event) => {
      if (box.current?.open && (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current.contains(e.target as Node))) box.current.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => (document.removeEventListener("click", close), document.removeEventListener("keydown", close));
  }, []);
  return (
    <details ref={box} className="relative min-w-0" aria-busy={pending}>
      <summary aria-label={`${label}${name ? `: ${name}` : ""}`} className={`flex h-10 cursor-pointer list-none items-center gap-2 rounded-[10px] border border-line bg-surface px-3 text-sm font-semibold hover:bg-background ${pending ? "opacity-60" : ""}`}>
        <span className="max-w-60 truncate">{name ?? label}</span>
        <Icon name="chevron" size={14} />
      </summary>
      <ul className="absolute start-0 top-12 z-50 max-h-[60vh] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 text-start text-sm shadow-xl">
        {list.map((c) => {
          const on = c.id === current;
          return (
            <li key={c.id}>
              <button
                type="button"
                disabled={pending}
                aria-current={on ? "true" : undefined}
                onClick={() => (on ? box.current?.removeAttribute("open") : open(c.id))}
                className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-start ${on ? "bg-brand-soft font-semibold text-brand-dark" : "hover:bg-background"}`}
              >
                <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand-tint text-xs font-bold text-brand-dark">{c.name.trim().charAt(0)}</span>
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                {on && <span aria-hidden>✓</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/**
 * The company is one per sign-in, not per tab. When it changes in one tab, tabs still showing the previous
 * company reload at once, so nothing typed there is ever saved into the wrong company.
 */
export function CompanyWatch({ companyId, loginId }: { companyId: string | null; loginId: string }) {
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel("dtcrm-company");
    ch.onmessage = (e: MessageEvent<{ companyId: string | null; loginId: string }>) => {
      if (e.data.loginId === loginId && e.data.companyId !== companyId) window.location.assign("/");
    };
    ch.postMessage({ companyId, loginId });
    return () => ch.close();
  }, [companyId, loginId]);
  return null;
}
