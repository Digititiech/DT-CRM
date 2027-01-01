"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { Integration, IntegrationCategory } from "@/lib/integrations/catalog";
import { requestIntegrationAction } from "./actions";

/** The catalog: search, category filter, and a card per integration with what you can do with it now. */
export function IntegrationsGrid(p: { lang: "ar" | "en"; categories: { key: IntegrationCategory; ar: string; en: string }[]; items: Integration[]; requested: string[]; connected: Record<string, string>; unlinked: Record<string, string>; /** Not linked, and cannot be yet: the page says why. */ waiting: string[]; demo: boolean }) {
  const t = useTranslations("integrations");
  const router = useRouter();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<IntegrationCategory | "all">("all");
  const [asking, setAsking] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const name = (i: Integration) => (p.lang === "en" ? i.nameEn : i.nameAr);
  const desc = (i: Integration) => (p.lang === "en" ? i.descEn : i.descAr);
  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    return p.items.filter((i) => (cat === "all" || i.category === cat) && (!k || `${i.nameAr} ${i.nameEn} ${i.descAr} ${i.descEn}`.toLowerCase().includes(k)));
  }, [p.items, q, cat]);
  const pill = (on: boolean) => `h-9 shrink-0 rounded-full border px-3.5 text-sm ${on ? "border-foreground bg-foreground text-white" : "border-line bg-surface text-muted hover:text-foreground"}`;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} aria-label={t("search")} className="h-10 w-64 rounded-[10px] border border-line bg-surface px-3 text-sm" />
        <div className="flex gap-1.5 overflow-x-auto">
          <button type="button" onClick={() => setCat("all")} className={pill(cat === "all")}>{t("all")}</button>
          {p.categories.map((c) => (
            <button key={c.key} type="button" onClick={() => setCat(c.key)} className={pill(cat === c.key)}>{p.lang === "en" ? c.en : c.ar}</button>
          ))}
        </div>
      </div>

      {([false, true] as const).map((later) => {
        const list = shown.filter((i) => (i.status === "soon") === later);
        if (!list.length) return null;
        return (
          <div key={String(later)} className={`flex flex-col gap-5 ${later ? "border-t border-line pt-5" : ""}`}>
            {later && (
              <div>
                <h2 className="text-lg font-bold">{t("laterTitle")}</h2>
                <p className="text-sm text-muted">{t("laterHelp")}</p>
              </div>
            )}
      {p.categories
        .filter((c) => list.some((i) => i.category === c.key))
        .map((c) => (
          <section key={c.key} className="flex flex-col gap-2.5">
            <h3 className="text-sm font-semibold text-muted">{p.lang === "en" ? c.en : c.ar}</h3>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {list
                .filter((i) => i.category === c.key)
                .map((i) => {
                  const asked = p.requested.includes(i.key);
                  const conn = p.connected[i.key];
                  return (
                    <article key={i.key} className={`flex flex-col gap-3 rounded-[14px] border p-4 ${later ? "border-dashed border-line bg-background" : "border-line bg-surface"}`}>
                      <div className="flex items-start gap-3">
                        <span aria-hidden style={later ? undefined : { background: i.color }} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] text-[13px] font-bold ${later ? "bg-gray-200 text-gray-600" : "text-white"}`} dir="ltr">{i.mark}</span>
                        <div className="min-w-0 flex-1">
                          <h4 className="font-semibold" dir="auto">{name(i)}</h4>
                          <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${i.status === "soon" ? "bg-gray-200 text-gray-700" : p.unlinked[i.key] ? "bg-amber-100 text-amber-900" : conn ? "bg-green-100 text-green-800" : "bg-brand-soft text-brand-dark"}`}>
                            {i.status === "soon" ? t("soon") : p.unlinked[i.key] ? p.unlinked[i.key] : conn ? `${t("connected")} · ${conn}` : i.status === "builtin" ? t("builtin") : t("available")}
                          </span>
                        </div>
                      </div>
                      <p className="flex-1 text-sm leading-6 text-muted">{desc(i)}</p>
                      {i.status !== "soon" && i.href ? (
                        <Link href={i.href} className="flex h-9 items-center justify-center rounded-[10px] border border-line text-sm font-semibold hover:border-brand hover:text-brand">
                          {conn ? t("manage") : p.unlinked[i.key] ? t(p.waiting.includes(i.key) ? "seeStatus" : "linkNow") : i.status === "builtin" ? t("open") : t("connect")}
                        </Link>
                      ) : asked ? (
                        <span className="flex h-9 items-center justify-center rounded-[10px] bg-background text-sm text-muted">✓ {t("asked")}</span>
                      ) : asking === i.key ? (
                        <form
                          className="flex flex-col gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            start(async () => {
                              setErr(null);
                              const r = await requestIntegrationAction(i.key, note);
                              if (r.ok) { setAsking(null); setNote(""); router.refresh(); } else setErr(r.error);
                            });
                          }}
                        >
                          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder={t("notePh")} className="rounded-[10px] border border-line bg-surface p-2 text-sm" />
                          <div className="flex gap-2">
                            <button disabled={pending} className="h-9 flex-1 rounded-[10px] bg-brand text-sm font-semibold text-brand-ink disabled:opacity-50">{t("send")}</button>
                            <button type="button" onClick={() => setAsking(null)} className="h-9 px-3 text-sm text-muted">{t("cancel")}</button>
                          </div>
                          {err && <p role="alert" className="text-xs text-danger">{err}</p>}
                        </form>
                      ) : (
                        <button type="button" disabled={p.demo} onClick={() => setAsking(i.key)} className="h-9 rounded-[10px] border border-dashed border-line text-sm font-semibold text-muted hover:border-brand hover:text-brand disabled:opacity-50">
                          {t("ask")}
                        </button>
                      )}
                    </article>
                  );
                })}
            </div>
          </section>
        ))}
          </div>
        );
      })}
      {!shown.length && <p className="text-sm text-muted">{t("none")}</p>}
    </div>
  );
}
