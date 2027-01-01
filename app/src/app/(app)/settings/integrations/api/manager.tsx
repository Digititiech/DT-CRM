"use client";
import { useDates } from "@/lib/use-dates";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { SCOPE_GROUPS, scopeLabel } from "@/lib/integrations/reference";
import { inputCls } from "@/components/ui-classes";
import { createApiKeyAction, revokeApiKeyAction } from "../actions";

type Key = { id: string; name: string; prefix: string; scopes: string[]; createdAt: string; lastUsedAt: string | null; revokedAt: string | null };

export function ApiKeysManager({ scopes, keys, demo }: { scopes: string[]; keys: Key[]; demo: boolean }) {
  const t = useTranslations("integrations");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>(["contacts:read", "contacts:write", "cards:read", "cards:write"]);
  const dt = useDates();
  const d = (iso: string | null) => (iso ? dt.at(iso) : "—");
  return (
    <div className="flex flex-col gap-4">
      {made && (
        <div role="status" className="rounded-[14px] border border-green-300 bg-green-50 p-4 text-sm">
          <div className="font-semibold text-green-900">{t("api_made")}</div>
          <p className="text-green-900/80">{t("api_madeHelp")}</p>
          <code dir="ltr" className="mt-2 block select-all break-all rounded-[8px] bg-white px-2 py-1.5 text-xs">{made}</code>
          <button type="button" onClick={() => setMade(null)} className="mt-2 text-xs font-semibold text-green-900">{t("done")}</button>
        </div>
      )}
      <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
        <table className="stack w-full text-sm">
          <thead className="bg-background text-xs text-muted">
            <tr><th className="px-3 py-2 text-start font-normal">{t("api_name")}</th><th className="text-start font-normal">{t("api_key")}</th><th className="text-start font-normal">{t("api_scopes")}</th><th className="text-start font-normal">{t("api_used")}</th><th /></tr>
          </thead>
          <tbody>
            {keys.length === 0 && <tr><td colSpan={5} className="px-3 py-4 text-muted">{t("api_none")}</td></tr>}
            {keys.map((k) => (
              <tr key={k.id} className={`border-t border-line-soft ${k.revokedAt ? "opacity-50" : ""}`}>
                <td className="px-3 py-2 font-semibold">{k.name}</td>
                <td data-label={t("api_key")} dir="ltr" className="pe-4 text-start font-mono text-xs">{k.prefix}…</td>
                <td data-label={t("api_scopes")} className="max-w-80 text-xs">{k.scopes.length >= scopes.length ? t("api_allScopes") : k.scopes.map((x) => scopeLabel(x, locale)).join("، ")}</td>
                <td data-label={t("api_used")} className="text-xs text-muted">{k.revokedAt ? t("api_revoked") : d(k.lastUsedAt)}</td>
                <td className="px-3 text-end">
                  {!k.revokedAt && (
                    <button disabled={pending} onClick={() => confirm(t("api_revokeConfirm")) && start(async () => { const r = await revokeApiKeyAction(k.id); if (r.ok) router.refresh(); else setErr(r.error); })} className="text-xs font-semibold text-danger">
                      {t("api_revoke")}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        className="grid gap-3 rounded-[14px] border border-line bg-surface p-4"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            setErr(null);
            const r = await createApiKeyAction(name, picked);
            if (r.ok && r.value) { setMade(r.value as string); setName(""); router.refresh(); } else if (!r.ok) setErr(r.error);
          });
        }}
      >
        <h3 className="font-semibold">{t("api_new")}</h3>
        <label className="grid gap-1 text-sm sm:max-w-sm">{t("api_name")}<input required value={name} onChange={(e) => setName(e.target.value)} placeholder={t("api_namePh")} className={inputCls} /></label>
        <fieldset className="grid gap-3 text-sm">
          <legend className="mb-1 flex w-full flex-wrap items-center gap-3 font-semibold">
            {t("api_scopes")}
            <button type="button" onClick={() => setPicked([...scopes])} className="text-xs font-normal text-brand underline">{t("api_all")}</button>
            <button type="button" onClick={() => setPicked([])} className="text-xs font-normal text-muted underline">{t("api_none_pick")}</button>
          </legend>
          {SCOPE_GROUPS.map((g) => {
            const ids = g.scopes.map((x) => x.scope as string);
            const all = ids.every((x) => picked.includes(x));
            return (
              <div key={g.key} className="rounded-[10px] border border-line-soft p-3">
                <label className="mb-1.5 flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={all} onChange={() => setPicked(all ? picked.filter((x) => !ids.includes(x)) : [...new Set([...picked, ...ids])])} />
                  {locale === "en" ? g.en : g.ar}
                </label>
                <div className="grid gap-1.5 ps-6 sm:grid-cols-2">
                  {g.scopes.map((x) => (
                    <label key={x.scope} className="flex items-start gap-2">
                      <input type="checkbox" className="mt-1" checked={picked.includes(x.scope)} onChange={() => setPicked(picked.includes(x.scope) ? picked.filter((y) => y !== x.scope) : [...picked, x.scope])} />
                      <span>
                        {locale === "en" ? x.en : x.ar} <code dir="ltr" className="text-[11px] text-subtle">{x.scope}</code>
                        {(x.scope === "messages:send" || x.scope === "contacts:delete") && <span className="block text-xs text-amber-700">{x.scope === "messages:send" ? t("sc_sendWarn") : t("sc_deleteWarn")}</span>}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
        </fieldset>
        <button disabled={pending || demo} className="h-10 justify-self-start rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-50">{t("api_create")}</button>
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      </form>
    </div>
  );
}
