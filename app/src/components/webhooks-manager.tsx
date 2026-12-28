"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { inputCls } from "@/components/ui-classes";

type Delivery = { id: string; event: string; status: string; attempts: number; responseCode: number | null; error: string | null; createdAt: string };
type Hook = { id: string; name: string; url: string; events: string[]; active: boolean; failures: number; lastStatus: number | null; lastAt: string | null; deliveries: Delivery[] };

type Res = { ok: true; value?: unknown } | { ok: false; error: string };
export type WebhookActions = {
  create: (v: { name: string; url: string; events: string[] }) => Promise<Res>;
  update: (id: string, v: { active?: boolean }) => Promise<Res>;
  rotate: (id: string) => Promise<Res>;
  remove: (id: string, word: string) => Promise<Res>;
  test: (id: string) => Promise<Res>;
};

/** Addresses that receive events: a company's (settings) and the platform's own (console). */
export function WebhooksManager({ events, hooks, demo, actions, defaults }: { events: { key: string; name: string }[]; hooks: Hook[]; demo: boolean; actions: WebhookActions; defaults: string[] }) {
  const t = useTranslations("integrations");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [secret, setSecret] = useState<{ id: string; value: string } | null>(null);
  const [adding, setAdding] = useState(hooks.length === 0);
  const [form, setForm] = useState({ name: "", url: "", events: defaults });
  const run = (fn: () => Promise<Res>, then?: (v: unknown) => void) =>
    start(async () => {
      setErr(null);
      const r = await fn();
      if (r.ok) { then?.(r.value); router.refresh(); } else setErr(r.error);
    });
  const toggle = (list: string[], e: string) => (list.includes(e) ? list.filter((x) => x !== e) : [...list, e]);
  const evName = (e: string) => events.find((x) => x.key === e)?.name ?? e;
  const badge = (st: string, code: number | null) =>
    st === "done" ? "bg-green-100 text-green-800" : st === "failed" ? "bg-red-100 text-red-800" : code ? "bg-amber-100 text-amber-900" : "bg-gray-100 text-gray-600";

  return (
    <div className="flex flex-col gap-4">
      {secret && (
        <div role="status" className="rounded-[14px] border border-green-300 bg-green-50 p-4 text-sm">
          <div className="font-semibold text-green-900">{t("wh_secret")}</div>
          <p className="text-green-900/80">{t("wh_secretHelp")}</p>
          <code dir="ltr" className="mt-2 block select-all break-all rounded-[8px] bg-white px-2 py-1.5 text-xs">{secret.value}</code>
          <button type="button" onClick={() => setSecret(null)} className="mt-2 text-xs font-semibold text-green-900">{t("done")}</button>
        </div>
      )}

      {hooks.map((h) => (
        <article key={h.id} className="rounded-[14px] border border-line bg-surface p-4">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold">{h.name}</h3>
              <div dir="ltr" className="truncate text-start text-xs text-muted">{h.url}</div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {h.events.map((e) => <span key={e} className="rounded-full bg-background px-2 py-0.5 text-[11px]">{evName(e)}</span>)}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={h.active} disabled={pending} onChange={(e) => run(() => actions.update(h.id, { active: e.target.checked }))} />
              {h.active ? t("on") : t("off")}
            </label>
          </div>
          {!h.active && h.failures >= 50 && <p className="mt-2 text-xs text-danger">{t("wh_autoOff")}</p>}
          <div className="mt-3 flex flex-wrap gap-2 text-sm">
            <button disabled={pending} onClick={() => run(() => actions.test(h.id))} className="h-8 rounded-[8px] border border-line px-3">{t("wh_test")}</button>
            <button disabled={pending} onClick={() => run(() => actions.rotate(h.id), (v) => v && setSecret({ id: h.id, value: v as string }))} className="h-8 rounded-[8px] border border-line px-3">{t("wh_rotate")}</button>
            <button disabled={pending} onClick={() => { const w = prompt(t("wh_deleteConfirm")); if (w) run(() => actions.remove(h.id, w)); }} className="h-8 rounded-[8px] px-3 text-danger">{t("delete")}</button>
          </div>
          {h.deliveries.length > 0 && (
            <table className="mt-3 w-full text-xs">
              <thead className="text-muted"><tr><th className="py-1 text-start font-normal">{t("wh_event")}</th><th className="text-start font-normal">{t("wh_result")}</th><th className="text-start font-normal">{t("wh_when")}</th></tr></thead>
              <tbody>
                {h.deliveries.map((d) => (
                  <tr key={d.id} className="border-t border-line-soft">
                    <td className="py-1.5">{d.event === "ping" ? t("wh_ping") : evName(d.event)}</td>
                    <td><span className={`rounded-full px-2 py-0.5 ${badge(d.status, d.responseCode)}`}>{t(`st_${d.status}`)}{d.responseCode ? ` · ${d.responseCode}` : ""}</span>{d.error && d.status !== "done" && <span dir="ltr" className="ms-2 text-muted">{d.error.slice(0, 60)}</span>}</td>
                    <td className="text-muted">{new Date(d.createdAt).toLocaleString("ar-AE", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Dubai" })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </article>
      ))}

      {adding ? (
        <form
          className="grid gap-3 rounded-[14px] border border-brand/40 bg-surface p-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => actions.create(form), (v) => { const r = v as { id: string; secret: string } | undefined; if (r) setSecret({ id: r.id, value: r.secret }); setAdding(false); setForm({ name: "", url: "", events: defaults }); });
          }}
        >
          <h3 className="font-semibold">{t("wh_new")}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">{t("wh_name")}<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Zapier" className={inputCls} /></label>
            <label className="grid gap-1 text-sm">{t("wh_url")}<input required dir="ltr" type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://hooks.zapier.com/…" className={inputCls} /></label>
          </div>
          <fieldset className="grid gap-1.5 text-sm sm:grid-cols-2">
            <legend className="mb-1 font-semibold">{t("wh_events")}</legend>
            {events.map((e) => (
              <label key={e.key} className="flex items-center gap-2"><input type="checkbox" checked={form.events.includes(e.key)} onChange={() => setForm({ ...form, events: toggle(form.events, e.key) })} />{e.name}</label>
            ))}
          </fieldset>
          <div className="flex gap-2">
            <button disabled={pending || demo} className="h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-50">{t("wh_add")}</button>
            {hooks.length > 0 && <button type="button" onClick={() => setAdding(false)} className="h-10 px-3 text-sm text-muted">{t("cancel")}</button>}
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="h-10 self-start rounded-[10px] border border-dashed border-line px-4 text-sm font-semibold hover:border-brand hover:text-brand">+ {t("wh_new")}</button>
      )}
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
    </div>
  );
}
