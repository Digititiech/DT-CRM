"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons";

export type NavItem = { href: string; label: string; desc: string; icon: IconName; keywords: string };
export type NavGroup = { title: string; items: NavItem[] };

/** Arabic-aware matching: no diacritics, one alef, ه/ة and ي/ى alike, any case. */
const norm = (v: string) =>
  v
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The settings menu: groups with icons, a search box that also finds settings inside pages
 * (logo, working hours, SMTP, stamp, API…), "/" to search from anywhere on the page, and on
 * phones a compact bar that opens the full menu.
 */
export function SettingsNav({ title, groups, labels }: { title: string; groups: NavGroup[]; labels: { search: string; none: string; browse: string; hint: string } }) {
  const path = usePathname();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const params = useSearchParams();
  const tab = params.get("tab");
  // A link to a tab is active on that tab; a page link is active on the page's own (first) tab.
  const active = (href: string) => {
    const [p, qs] = href.split("?");
    const want = new URLSearchParams(qs ?? "").get("tab");
    const onPage = p === "/settings" ? path === "/settings" : path.startsWith(p);
    if (!onPage) return false;
    if (want) return tab === want;
    const siblings = groups.flatMap((g) => g.items).filter((i) => i.href.startsWith(`${p}?tab=`));
    return !tab || !siblings.some((i) => i.href.endsWith(`tab=${tab}`));
  };
  const current = groups.flatMap((g) => g.items).find((i) => active(i.href));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        setOpen(true);
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useMemo(() => {
    const words = norm(q).split(" ").filter(Boolean);
    if (!words.length) return null;
    return groups
      .map((g) => ({ ...g, items: g.items.filter((i) => words.every((w) => norm(`${i.label} ${i.desc} ${i.keywords} ${g.title}`).includes(w))) }))
      .filter((g) => g.items.length);
  }, [q, groups]);

  const go = (href: string) => {
    setQ("");
    setOpen(false);
    router.push(href);
  };
  const shown = results ?? groups;

  return (
    <aside aria-label={title} className="shrink-0 border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:w-[272px] md:overflow-y-auto md:border-b-0 md:border-e">
      <div className="flex flex-col gap-3 px-4 pb-3 pt-5">
        <h1 className="px-1 text-xl font-bold">{title}</h1>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-subtle"><Icon name="search" size={16} /></span>
          <input
            ref={input}
            type="search"
            value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results?.[0]?.items[0]) go(results[0].items[0].href);
              if (e.key === "Escape") setQ("");
            }}
            placeholder={labels.search}
            aria-label={labels.search}
            className="h-10 w-full rounded-[10px] border border-line bg-background ps-9 pe-10 text-sm outline-none focus:border-brand focus:bg-surface"
          />
          {!q && <kbd className="pointer-events-none absolute inset-y-0 end-2 my-auto hidden h-6 items-center rounded border border-line bg-surface px-1.5 text-[11px] text-subtle md:flex">/</kbd>}
        </div>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center justify-between rounded-[10px] border border-line px-3 py-2 text-sm md:hidden">
          <span className="flex items-center gap-2 font-medium">
            {current && <Icon name={current.icon} size={16} />}
            {current?.label ?? labels.browse}
          </span>
          <Icon name="chevron" size={16} className={open ? "rotate-180" : ""} />
        </button>
      </div>

      <nav className={`${open || results ? "flex" : "hidden"} flex-col gap-3 px-3 pb-6 md:flex`}>
        {results && results.length === 0 && <p className="px-2 text-sm text-muted">{labels.none}</p>}
        {shown.map((g) => (
          <div key={g.title} className="flex flex-col gap-0.5">
            <div className="px-2 pb-1 text-[11px] font-semibold text-subtle">{g.title}</div>
            {g.items.map((i) => {
              const on = active(i.href);
              return (
                <Link
                  key={i.href}
                  href={i.href}
                  onClick={() => { setQ(""); setOpen(false); }}
                  aria-current={on ? "page" : undefined}
                  title={i.desc}
                  className={`group flex items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-sm ${on ? "bg-brand-soft font-semibold text-brand-dark" : "text-gray-700 hover:bg-background"}`}
                >
                  <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${on ? "bg-brand text-white" : "bg-line-soft text-gray-600 group-hover:bg-surface"}`}>
                    <Icon name={i.icon} size={15} />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate leading-7">{i.label}</span>
                    {results && <span className="text-xs font-normal leading-snug text-muted">{i.desc}</span>}
                  </span>
                </Link>
              );
            })}
          </div>
        ))}
        {!results && <p className="hidden px-2 text-[11px] text-subtle md:block">{labels.hint}</p>}
      </nav>
    </aside>
  );
}
