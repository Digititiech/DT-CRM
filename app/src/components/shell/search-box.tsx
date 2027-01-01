"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Icon, type IconName } from "@/components/icons";
import { formatMoney, toMinor } from "@/lib/finance/money";
import type { SearchGroup, SearchResult } from "@/lib/search";
import { formatPhone } from "@/lib/ui/phone";
import { useDates } from "@/lib/use-dates";

const ICON: Record<SearchGroup, IconName> = { contacts: "contacts", chats: "chat", cards: "work", tasks: "tasks", quotes: "finance", invoices: "finance" };
const OPEN = "dt-search";
type Answer = { q: string; groups: SearchGroup[]; results: SearchResult };

/** Opens the search from anywhere: the top bar, the phone's home page and its "More" list. */
export function SearchButton({ label, hint, className, children }: { label: string; hint?: string; className: string; children?: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={hint ? `${label} (${hint})` : label} onClick={() => window.dispatchEvent(new Event(OPEN))} className={className}>
      <Icon name="search" size={18} />
      {children}
    </button>
  );
}

/** One search for everything about a person or a number, grouped (order of 2027-01-02, item 8). Ctrl+K opens it. */
export function SearchDialog() {
  const t = useTranslations("search");
  const tf = useTranslations("finance");
  const tw = useTranslations("work");
  const locale = useLocale() === "en" ? "en" : "ar";
  const dt = useDates();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [ans, setAns] = useState<Answer | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const term = q.trim();

  useEffect(() => {
    const open = () => {
      if (!dialog.current?.open) dialog.current?.showModal();
    };
    const key = (e: KeyboardEvent) => {
      // The settings menu has its own search on the same keys.
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey) || e.defaultPrevented || location.pathname.startsWith("/settings")) return;
      e.preventDefault();
      open();
    };
    window.addEventListener(OPEN, open);
    window.addEventListener("keydown", key);
    return () => (window.removeEventListener(OPEN, open), window.removeEventListener("keydown", key));
  }, []);

  useEffect(() => {
    if (term.length < 2) return;
    const stop = new AbortController();
    const h = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: stop.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((r: Omit<Answer, "q">) => (setAns({ q: term, ...r }), setFailed(false), setAt(0)))
        .catch((e: Error) => e.name !== "AbortError" && setFailed(true));
    }, 250);
    return () => (clearTimeout(h), stop.abort());
  }, [term]);

  const close = () => {
    dialog.current?.close();
    setQ("");
    setAns(null);
  };
  const shown = ans && ans.q === term ? ans : null;
  const groups = shown ? shown.groups.filter((g) => shown.results[g].length) : [];
  const flat = groups.flatMap((g) => shown!.results[g]);
  const more: Record<SearchGroup, string> = { contacts: `/contacts?q=${encodeURIComponent(term)}`, chats: "/inbox", cards: "/work", tasks: "/tasks", quotes: `/finance/quotes?q=${encodeURIComponent(term)}`, invoices: `/finance/invoices?q=${encodeURIComponent(term)}` };
  const state = (g: SearchGroup, v: string) => (g === "quotes" || g === "invoices" ? tf(`st_${v}`) : g === "cards" ? tw(`statuses.${v}` as "statuses.open") : t(v === "archived" ? "archived" : v === "done" ? "done" : "open"));
  return (
    <dialog
      ref={dialog}
      aria-label={t("title")}
      onClose={() => (setQ(""), setAns(null))}
      onClick={(e) => e.target === dialog.current && close()}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-surface text-foreground backdrop:bg-black/40 md:mx-auto md:mt-[8vh] md:h-auto md:max-h-[80vh] md:w-[640px] md:rounded-2xl md:shadow-2xl"
    >
      <div className="flex max-h-[inherit] flex-col max-md:h-full">
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-3">
          <Icon name="search" size={18} className="shrink-0 text-subtle" />
          <input
            type="search"
            value={q}
            autoFocus
            maxLength={80}
            autoComplete="off"
            enterKeyHint="search"
            aria-label={t("title")}
            placeholder={t("placeholder")}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") (e.preventDefault(), setAt((n) => Math.min(n + 1, flat.length - 1)));
              else if (e.key === "ArrowUp") (e.preventDefault(), setAt((n) => Math.max(n - 1, 0)));
              else if (e.key === "Enter" && flat[at]) (router.push(flat[at].href), close());
            }}
            className="h-14 min-w-0 flex-1 bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          <button type="button" onClick={close} className="h-10 shrink-0 rounded-lg px-3 text-sm text-muted hover:bg-background">{t("close")}</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2" aria-live="polite">
          {term.length < 2 ? (
            <p className="p-4 text-sm text-muted">{t("start")}</p>
          ) : failed ? (
            <p role="alert" className="p-4 text-sm text-red-800">{t("failed")}</p>
          ) : !shown ? (
            <p className="p-4 text-sm text-muted">{t("loading")}</p>
          ) : !flat.length ? (
            <p className="p-4 text-sm text-muted">{t("none", { q: term })}</p>
          ) : (
            groups.map((g) => (
              <section key={g} aria-labelledby={`sg-${g}`} className="mb-2">
                <h2 id={`sg-${g}`} className="flex items-center gap-2 px-2 py-1.5 text-xs font-semibold text-muted">
                  <Icon name={ICON[g]} size={15} />
                  <span className="flex-1">{t(`g_${g}`)}</span>
                  {shown.results[g].length >= 6 && <Link href={more[g]} onClick={close} className="text-brand">{t("more")}</Link>}
                </h2>
                <ul>
                  {shown.results[g].map((r) => (
                    <li key={r.id}>
                      <Link href={r.href} onClick={close} className={`flex min-h-12 items-center gap-3 rounded-lg px-2 py-2 text-sm text-foreground hover:bg-background ${flat[at] === r ? "bg-brand-soft" : ""}`}>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium" dir={g === "quotes" || g === "invoices" ? "ltr" : "auto"} style={{ textAlign: "start" }}>{r.title || t("draft")}</span>
                          <span className="block truncate text-xs text-subtle">{r.phone ? <bdi dir="ltr">{formatPhone(r.phone)}</bdi> : r.sub}</span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-0.5 text-xs text-subtle">
                          {r.amount && r.currency ? <span dir="ltr" className="whitespace-nowrap font-medium text-foreground tabular-nums">{formatMoney(toMinor(r.amount, r.currency), r.currency, locale)}</span> : r.at ? <span>{dt.day(r.at)}</span> : null}
                          {r.status && <span>{state(g, r.status)}</span>}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>
    </dialog>
  );
}
