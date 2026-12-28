"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { inputCls } from "@/components/ui-classes";
import { PLATFORM_SCOPE_GROUPS, PLATFORM_SCOPES } from "@/lib/platform-api/reference";
import { createKeyAction, revokeKeyAction } from "./actions";

type Key = { id: string; name: string; prefix: string; scopes: string[]; ips: string[]; expires: string | null; expired: boolean; used: string | null; revoked: boolean };
/** Permissions whose misuse is hard to undo, or that open a company's customers. */
const STRONG = ["companies:delete", "company_keys", "users:write", "users:access", "users:delete"];
const EMPTY = { name: "", ips: "", days: 365, scopes: ["companies:read"] as string[] };

export function KeysManager({ keys }: { keys: Key[] }) {
  const t = useTranslations("platform.api");
  const ti = useTranslations("integrations");
  const en = useLocale() === "en";
  const L = (x: { ar: string; en: string }) => (en ? x.en : x.ar);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(EMPTY);
  const label = (x: string) => PLATFORM_SCOPE_GROUPS.flatMap((g) => [...g.scopes] as { scope: string; ar: string; en: string }[]).find((y) => y.scope === x);
  const set = (scopes: string[]) => setF({ ...f, scopes });

  return (
    <div className="flex flex-col gap-3">
      {made && (
        <div role="status" className="rounded-[14px] border border-green-300 bg-green-50 p-4 text-sm">
          <div className="font-semibold text-green-900">{ti("api_made")}</div>
          <p className="text-green-900/80">{ti("api_madeHelp")}</p>
          <code dir="ltr" className="mt-2 block select-all break-all rounded-[8px] bg-white px-2 py-1.5 text-xs">{made}</code>
          <button type="button" onClick={() => setMade(null)} className="mt-2 text-xs font-semibold text-green-900">{ti("done")}</button>
        </div>
      )}
      {keys.length === 0 && !adding && <p className="text-sm text-muted">{ti("api_none")}</p>}
      {keys.map((k) => {
        const off = k.revoked || k.expired;
        return (
          <article key={k.id} className={`flex flex-wrap items-start gap-3 rounded-[14px] border border-line bg-surface p-4 text-sm ${off ? "opacity-60" : ""}`}>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold">{k.name} <code dir="ltr" className="text-xs font-normal text-muted">{k.prefix}…</code></h3>
              <p className="mt-1 text-xs text-muted">{k.scopes.length >= PLATFORM_SCOPES.length ? ti("api_allScopes") : k.scopes.map((x) => { const l = label(x); return l ? L(l) : x; }).join(en ? "; " : "؛ ")}</p>
              <p className="mt-1 text-xs text-muted">
                {k.revoked ? ti("api_revoked") : k.expired ? t("expired") : k.expires ? t("until", { date: k.expires }) : t("noEnd")} · {ti("api_used")}: {k.used ?? "—"}
                {k.ips.length > 0 && <> · <span dir="ltr">{k.ips.join(", ")}</span></>}
              </p>
            </div>
            {!off && (
              <button disabled={pending} onClick={() => confirm(ti("api_revokeConfirm")) && start(async () => { const r = await revokeKeyAction(k.id); if (r.ok) router.refresh(); else setErr(r.error); })} className="h-8 px-2 text-sm font-semibold text-danger">{ti("api_revoke")}</button>
            )}
          </article>
        );
      })}

      {!adding ? (
        <button type="button" onClick={() => setAdding(true)} className="h-10 self-start rounded-[10px] border border-dashed border-line px-4 text-sm font-semibold hover:border-brand hover:text-brand">+ {ti("api_new")}</button>
      ) : (
        <form
          className="grid gap-4 rounded-[14px] border border-brand/40 bg-surface p-4"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              setErr(null);
              const r = await createKeyAction(f);
              if (!r.ok) return setErr(r.error);
              setMade(r.value as string);
              setF(EMPTY);
              setAdding(false);
              router.refresh();
            });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">{ti("api_name")}<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t("namePh")} className={inputCls} /></label>
            <label className="grid gap-1 text-sm">
              {t("ends")}
              <select value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })} className={inputCls}>
                {[30, 90, 365, 0].map((d) => <option key={d} value={d}>{d ? t("days", { n: d }) : t("noEnd")}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2">
              {t("ips")}
              <input dir="ltr" value={f.ips} onChange={(e) => setF({ ...f, ips: e.target.value })} placeholder="203.0.113.7, 198.51.100.0/24" className={inputCls} />
              <span className="text-xs text-muted">{t("ipsHelp")}</span>
            </label>
          </div>
          <fieldset className="grid gap-3 text-sm">
            <legend className="mb-1 flex w-full flex-wrap items-center gap-3 font-semibold">
              {ti("api_scopes")}
              <button type="button" onClick={() => set([...PLATFORM_SCOPES])} className="text-xs font-normal text-brand underline">{ti("api_all")}</button>
              <button type="button" onClick={() => set([])} className="text-xs font-normal text-muted underline">{ti("api_none_pick")}</button>
            </legend>
            {PLATFORM_SCOPE_GROUPS.map((g) => (
              <div key={g.key} className="rounded-[10px] border border-line-soft p-3">
                <div className="mb-2 font-semibold">{L(g)}</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {g.scopes.map((x) => (
                    <label key={x.scope} className="flex items-start gap-2">
                      <input type="checkbox" className="mt-1" checked={f.scopes.includes(x.scope)} onChange={() => set(f.scopes.includes(x.scope) ? f.scopes.filter((y) => y !== x.scope) : [...f.scopes, x.scope])} />
                      <span>
                        {L(x)}
                        {STRONG.includes(x.scope) && <span className="block text-xs text-amber-700">{t(`warn_${x.scope.replace(":", "_")}`)}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </fieldset>
          <div className="flex gap-2">
            <button disabled={pending || !f.scopes.length} className="h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-50">{ti("api_create")}</button>
            <button type="button" onClick={() => setAdding(false)} className="h-10 px-3 text-sm text-muted">{ti("cancel")}</button>
          </div>
        </form>
      )}
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
    </div>
  );
}
