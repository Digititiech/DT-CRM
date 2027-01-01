"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { MetaAppStatus, MetaModule } from "@/lib/meta/app";
import { btnCls, inputCls } from "@/components/ui-classes";
import { MetaReceiving } from "./meta-setup";
import { saveMetaAppAction } from "./actions";

const MODULES: MetaModule[] = ["messages", "comments", "whatsapp"];

/** Platform → Settings → Meta: the operator's one Meta app, what Meta approved, and who may try the rest. */
export function MetaPanel({ app, addresses, companies, legal, needs, fields }: { needs: Record<MetaModule, { scopes: string[]; assets: string[]; variation: string }>; fields: Record<"page" | "instagram" | "whatsapp_business_account", string[]>; app: MetaAppStatus | null; addresses: { key: string; value: string }[]; companies: { id: string; name: string }[]; legal: boolean }) {
  const t = useTranslations("platform.meta");
  const router = useRouter();
  const [busy, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState("");
  const save = (f: FormData) =>
    start(async () => {
      const r = await saveMetaAppAction({
        appId: String(f.get("appId")), secret: String(f.get("secret")), graphVersion: String(f.get("graphVersion")),
        configs: Object.fromEntries(MODULES.map((m) => [m, String(f.get(`config_${m}`) ?? "")])),
        approved: f.getAll("approved").map(String), humanAgent: f.get("humanAgent") === "on", testers: f.getAll("testers").map(String),
      }).catch(() => ({ ok: false as const, error: "other" }));
      setNote(r.ok ? { ok: true, text: t("saved") } : { ok: false, text: t(["appId", "secret", "graphVersion", "configs"].includes(r.error) ? (`x_${r.error}` as "x_other") : "x_other") });
      if (r.ok) router.refresh();
    });
  const box = "space-y-3 rounded-[12px] border border-line p-4";
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }} className="mt-4 space-y-5">
      {!legal && <p className="rounded-[10px] bg-amber-50 px-3 py-2 text-sm text-amber-900">{t("needLegal")}</p>}
      <section className={box}>
        <h3 className="font-bold">{t("app")}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">App ID<input name="appId" required dir="ltr" inputMode="numeric" autoComplete="off" defaultValue={app?.appId ?? ""} className={inputCls} /></label>
          <label className="grid gap-1 text-sm">App Secret<input name="secret" type="password" dir="ltr" autoComplete="new-password" className={inputCls} />{app?.hasSecret && <span className="text-xs text-subtle">{t("secretKept")}</span>}</label>
          <label className="grid gap-1 text-sm">{t("version")}<input name="graphVersion" required dir="ltr" placeholder="v27.0" defaultValue={app?.graphVersion ?? "v27.0"} className={inputCls} /></label>
        </div>
      </section>
      <section className={box}>
        <h3 className="font-bold">{t("addresses")}</h3>
        <p className="text-sm text-muted">{t("addressesHelp")}</p>
        <dl className="space-y-2">
          {addresses.map((a) => (
            <div key={a.key} className="flex flex-wrap items-center gap-2 text-sm">
              <dt className="w-full text-xs text-muted sm:w-52">{t(`a_${a.key}` as "a_webhook")}</dt>
              <dd className="flex min-w-0 flex-1 items-center gap-2">
                <code dir="ltr" className="min-w-0 break-all rounded bg-background px-2 py-1 text-xs">{a.value}</code>
                <button type="button" onClick={() => void navigator.clipboard.writeText(a.value).then(() => setCopied(a.key))} className="shrink-0 rounded-lg border border-line px-2.5 py-1 text-xs">{t(copied === a.key ? "copied" : "copy")}</button>
              </dd>
            </div>
          ))}
        </dl>
        {!app && <p className="text-xs text-muted">{t("tokenAfterSave")}</p>}
      </section>
      <MetaReceiving fields={fields} ready={!!app?.hasSecret} />
      <section className={box}>
        <h3 className="font-bold">{t("modules")}</h3>
        <p className="text-sm text-muted">{t("modulesHelp")}</p>
        {MODULES.map((m) => (
          <div key={m} className="grid items-end gap-3 border-t border-line-soft pt-3 sm:grid-cols-[1fr_auto]">
            <label className="grid gap-1 text-sm"><span className="font-semibold">{t(`m_${m}`)}</span><input name={`config_${m}`} dir="ltr" inputMode="numeric" placeholder="Configuration ID" defaultValue={app?.configs[m] ?? ""} className={inputCls} /></label>
            <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" name="approved" value={m} defaultChecked={app?.approved.includes(m)} className="h-4 w-4 accent-brand" />{t("approved")}</label>
            <details className="text-sm sm:col-span-2" open={!app?.configs[m]}>
              <summary className="cursor-pointer text-brand">{t("c_how")}</summary>
              <dl className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
                <dt className="text-muted">Login variation</dt><dd dir="ltr" className="sm:text-start">{needs[m].variation}</dd>
                <dt className="text-muted">Access token</dt><dd dir="ltr">System-user access token</dd>
                <dt className="text-muted">Token expiration</dt><dd dir="ltr">{m === "whatsapp" ? "60 days" : "Never"}</dd>
                <dt className="text-muted">Assets</dt><dd dir="ltr">{needs[m].assets.join(", ")}</dd>
                <dt className="text-muted">Permissions</dt><dd dir="ltr" className="break-words">{needs[m].scopes.join(", ")}</dd>
              </dl>
            </details>
          </div>
        ))}
        <label className="flex items-start gap-2 border-t border-line-soft pt-3 text-sm"><input type="checkbox" name="humanAgent" defaultChecked={app?.humanAgent} className="mt-0.5 h-4 w-4 accent-brand" /><span>{t("humanAgent")}<span className="block text-xs text-muted">{t("humanAgentHelp")}</span></span></label>
      </section>
      <section className={box}>
        <h3 className="font-bold">{t("testers")}</h3>
        <p className="text-sm text-muted">{t("testersHelp")}</p>
        <div className="grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
          {companies.map((c) => <label key={c.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="testers" value={c.id} defaultChecked={app?.testers.includes(c.id)} className="h-4 w-4 accent-brand" />{c.name}</label>)}
        </div>
      </section>
      {note && <p role={note.ok ? "status" : "alert"} className={`rounded-[10px] px-3 py-2 text-sm ${note.ok ? "bg-green-50 text-green-900" : "bg-red-50 text-red-800"}`}>{note.text}</p>}
      <button disabled={busy} className={btnCls}>{t("save")}</button>
    </form>
  );
}
