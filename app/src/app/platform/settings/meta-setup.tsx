"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useDates } from "@/lib/use-dates";
import { metaCheckAction, metaRegisterPageAction, type MetaCheck } from "./actions";

const btn = "h-9 rounded-[10px] border border-line px-3 text-sm font-semibold hover:bg-background disabled:opacity-50";
const good = "bg-green-50 text-green-900", bad = "bg-red-50 text-red-800", wait = "bg-amber-50 text-amber-900";

/** Is our address ready for Meta, what happened when it was asked, and what each product is subscribed to. */
export function MetaReceiving({ fields, ready }: { fields: Record<"page" | "instagram" | "whatsapp_business_account", string[]>; ready: boolean }) {
  const t = useTranslations("platform.meta");
  const dt = useDates();
  const [busy, start] = useTransition();
  const [d, setD] = useState<MetaCheck | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const check = () =>
    start(async () => {
      const r = await metaCheckAction().catch(() => null);
      if (r?.ok) setD(r.data);
      else setNote({ ok: false, text: t("w_failed") });
    });
  const register = () =>
    start(async () => {
      const r = await metaRegisterPageAction().catch(() => ({ ok: false as const, error: "other" }));
      setNote(r.ok ? { ok: true, text: t("w_registered") } : { ok: false, text: t("w_refused", { code: r.error }) });
      const c = await metaCheckAction().catch(() => null);
      if (c?.ok) setD(c.data);
    });
  return (
    <section className="space-y-3 rounded-[12px] border border-line p-4">
      <h3 className="font-bold">{t("w_title")}</h3>
      <p className="text-sm text-muted">{t("w_help")}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy || !ready} onClick={check} className={btn}>{t("w_test")}</button>
        <button type="button" disabled={busy || !ready} onClick={register} className={btn}>{t("w_register")}</button>
      </div>
      {note && <p role={note.ok ? "status" : "alert"} className={`rounded-[10px] px-3 py-2 text-sm ${note.ok ? good : bad}`}>{note.text}</p>}
      {d && (
        <p role="status" className={`rounded-[10px] px-3 py-2 text-sm font-semibold ${d.self.ok ? good : bad}`}>
          {t(d.self.ok ? "w_ready" : !d.self.reached ? "w_unreached" : d.self.right ? "w_openDoor" : "w_noAnswer")}
        </p>
      )}
      <ul className="space-y-2">
        {(["page", "instagram", "whatsapp_business_account"] as const).map((o) => {
          const c = d?.channels.find((x) => x.object === o);
          const on = c?.active && c.ourAddress && !c.missing.length;
          return (
            <li key={o} className="space-y-1.5 rounded-[10px] border border-line-soft p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1 font-semibold">{t(`o_${o}`)}</span>
                {c && c.active !== null && <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${on ? good : wait}`}>{t(!c.active ? "w_notOn" : !c.ourAddress ? "w_elsewhere" : c.missing.length ? "w_partly" : "w_on")}</span>}
              </div>
              <p className="text-xs text-muted">{t("w_fields")} <code dir="ltr" className="break-words">{fields[o].join(", ")}</code></p>
              {!!c?.missing.length && <p className="text-xs text-amber-900">{t("w_missing")} <code dir="ltr">{c.missing.join(", ")}</code></p>}
              {c && <p className="text-xs text-subtle">{c.lastEvent ? t("w_last", { at: dt.at(new Date(c.lastEvent)) }) : t("w_none")}</p>}
            </li>
          );
        })}
      </ul>
      {d?.error && <p className="text-xs text-amber-900">{t("w_noState", { code: d.error })}</p>}
      {d && (
        <div>
          <h4 className="text-sm font-semibold">{t("w_checks")}</h4>
          {d.checks.length === 0 ? <p className="text-sm text-muted">{t("w_noChecks")}</p> : (
            <ul className="mt-1 divide-y divide-line-soft text-sm">
              {d.checks.map((c, i) => (
                <li key={i} className="flex flex-wrap gap-x-3 py-1.5">
                  <span className="text-muted">{dt.at(new Date(c.at))}</span>
                  <span className={c.result === "ok" ? "text-emerald-700" : "text-danger"}>{t(`r_${c.result}`, { n: c.length })}</span>
                  <span className="text-xs text-subtle">{t(c.meta ? "w_fromMeta" : "w_fromOther")}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
