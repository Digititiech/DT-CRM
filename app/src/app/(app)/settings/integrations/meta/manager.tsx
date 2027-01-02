"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ConfirmDelete } from "@/components/confirm-delete";
import { btnCls } from "@/components/ui-classes";
import { Attempts, Verdict, type AttemptRow } from "./attempts";
import { linkAction, modulesAction, testAction, unlinkAction } from "./actions";

type Module = "messages" | "comments";
type Kind = "page" | "instagram";
type Access = "ready" | "waiting_approval" | "not_set_up";
type Asset = { id: string; kind: Kind; name: string; picture: string | null; status: "connected" | "broken"; error: string | null; modules: { key: Module; on: boolean; missing: boolean }[] };
type Offer = { connectionId: string; kind: Kind; id: string; name: string; picture: string | null; modules: Module[]; missing: string[] };

const quiet = "h-10 rounded-[10px] border border-line px-4 text-sm font-semibold disabled:opacity-50";
const RESULTS = ["signed_in", "no_assets", "refused", "expired", "failed", "waiting", "demo"];
const ERRORS = ["taken", "waiting_approval", "permission_missing", "not_shared", "choose_module", "try_later", "word", "meta_token", "meta_permission", "meta_rate", "meta_temporary", "meta_refused"];
const TINT: Record<Kind, string> = { page: "bg-blue-50 text-blue-800", instagram: "bg-pink-50 text-pink-800" };

function Face({ kind, picture, name }: { kind: Kind; picture: string | null; name: string }) {
  return (
    <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full text-base font-bold ${TINT[kind]}`}>
      {name.replace("@", "").slice(0, 1).toUpperCase()}
      {/* Meta's own picture address changes and expires; the letter behind it stays when it fails. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {picture && <img src={picture} alt="" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.style.display = "none")} className="absolute inset-0 h-full w-full object-cover" />}
    </span>
  );
}

export function MetaLinks({ result, demo, access, assets, offers, attempts, legal }: { result?: string; demo: boolean; access: Record<Module, Access>; assets: Asset[]; offers: Offer[]; attempts: AttemptRow[]; legal: { privacy: boolean; terms: boolean } }) {
  const t = useTranslations("meta");
  const router = useRouter();
  const [busy, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [picked, setPicked] = useState<Record<string, Module[]>>({});
  const say = (e?: string) => t(`e_${ERRORS.includes(e ?? "") ? e : "other"}` as "e_other");
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const r = await fn().catch(() => ({ ok: false, error: "other" }));
      setNote({ ok: r.ok, text: r.ok ? done : say(r.error) });
      if (r.ok) router.refresh();
    });
  // The record says more than the word in the address: shown while it is still the state of things.
  const last = attempts[0] && attempts[0].outcome !== "ok" && (!offers.length || result) ? attempts[0] : null;
  const canSignIn = !demo && access.messages === "ready";
  const badge = (a: Asset) => (a.status === "broken" ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800");

  return (
    <div className="flex flex-col gap-5">
      {last && <Verdict a={last} />}
      {result && RESULTS.includes(result) && !(last && ["no_assets", "refused", "failed"].includes(result)) && <p role="status" className={`rounded-[10px] px-4 py-2.5 text-sm ${result === "signed_in" ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-900"}`}>{t(`r_${result}` as "r_failed")}</p>}
      {note && <p role={note.ok ? "status" : "alert"} className={`rounded-[10px] px-4 py-2.5 text-sm ${note.ok ? "bg-green-50 text-green-900" : "bg-red-50 text-red-800"}`}>{note.text}</p>}

      {!assets.length && !last && (
        <p role="status" className="flex flex-wrap items-center gap-2 rounded-[14px] border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <b>{t("notLinked")}</b> {t(offers.length ? "nextPick" : canSignIn ? "nextSignIn" : access.messages === "waiting_approval" ? "nextWaiting" : "nextNotReady")}
        </p>
      )}
      <section className="flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-surface p-5">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="font-bold">{t(assets.length ? "signInAgain" : "signInTitle")}</h2>
          <p className="text-sm text-muted">{t(assets.length ? "signInAgainHelp" : "signInHelp")}</p>
          <p className="mt-1 text-sm text-muted">{t("portfolioHint")}</p>
        </div>
        {canSignIn ? (
          // A full page load: the route redirects to Meta.
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a href="/api/meta/connect?module=messages" className={`${btnCls} inline-flex items-center`}>{t("signIn")}</a>
        ) : (
          <span className="rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">{t(demo ? "r_demo" : `m_${access.messages}` as "m_waiting_approval")}</span>
        )}
        <p className="w-full text-xs text-subtle">
          {t("privacyNote")}{" "}
          {legal.privacy && <a href="/legal/privacy" target="_blank" className="underline">{t("privacy")}</a>}{legal.privacy && " · "}
          {legal.terms && <a href="/legal/terms" target="_blank" className="underline">{t("terms")}</a>}{legal.terms && " · "}
          <a href="/legal/data-deletion" target="_blank" className="underline">{t("deletion")}</a>
        </p>
      </section>

      {assets.map((a) => (
        <section key={a.id} aria-label={a.name} className="space-y-4 rounded-[14px] border border-line bg-surface p-5">
          <div className="flex items-center gap-3">
            <Face {...a} />
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-bold"><bdi>{a.name}</bdi></h2>
              <p className="text-sm text-muted">{t(`k_${a.kind}`)}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${badge(a)}`}>{t(a.status === "broken" ? "broken" : "connected")}</span>
          </div>
          {a.status === "broken" && <p className="rounded-[10px] bg-red-50 px-3 py-2 text-sm text-red-800">{t(a.error === "permission" ? "brokenPermission" : "brokenToken")}</p>}
          <ul className="divide-y divide-line-soft rounded-[12px] border border-line">
            {a.modules.map((m) => {
              const locked = access[m.key] !== "ready";
              return (
                <li key={m.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-40">
                    <div className="text-sm font-semibold">{t(`mod_${m.key}`)}</div>
                    <div className="text-xs text-muted">{t(`mod_${m.key}_help`)}</div>
                  </div>
                  {locked && !m.on ? (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">{t(`m_${access[m.key]}`)}</span>
                  ) : m.missing && !m.on ? (
                    // eslint-disable-next-line @next/next/no-html-link-for-pages
                    <a href={`/api/meta/connect?module=${m.key}`} className={`${quiet} inline-flex items-center`}>{t("grant")}</a>
                  ) : (
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label={t(`mod_${m.key}`)}
                      checked={m.on}
                      disabled={busy || demo}
                      onChange={() => run(() => modulesAction(a.id, a.modules.filter((x) => (x.key === m.key ? !m.on : x.on)).map((x) => x.key)), t("saved"))}
                      className="h-5 w-5 accent-brand"
                    />
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            {a.status === "broken" && canSignIn && (
              // eslint-disable-next-line @next/next/no-html-link-for-pages
              <a href="/api/meta/connect?module=messages" className={`${btnCls} inline-flex items-center`}>{t("reconnect")}</a>
            )}
            <button
              type="button"
              disabled={busy || demo}
              className={quiet}
              onClick={() => start(async () => {
                const r = await testAction(a.id).catch(() => ({ ok: false as const, error: "other" }));
                if (!r.ok) return setNote({ ok: false, text: say(r.error) });
                const x = "result" in r ? r.result : undefined;
                setNote(x?.ok ? { ok: true, text: t("testOk") } : { ok: false, text: t(!x?.token ? "testToken" : x.permissions.length ? "testPermission" : "testListening") });
                router.refresh();
              })}
            >
              {t("test")}
            </button>
            <ConfirmDelete action={(w) => unlinkAction(a.id, w).then((r) => (r.ok ? r : { ok: false as const, error: say(r.error) }))} title={t("unlinkTitle", { name: a.name })} body={t("unlinkBody")} label={t("unlink")} word={t("unlinkWord")} />
          </div>
        </section>
      ))}

      {offers.length > 0 && (
        <section className="space-y-3 rounded-[14px] border border-line bg-surface p-5">
          <h2 className="font-bold">{t("pick")}</h2>
          <p className="text-sm text-muted">{t("pickHelp")}</p>
          <ul className="divide-y divide-line-soft">
            {offers.map((o) => {
              const key = `${o.kind}:${o.id}`, open = o.modules.filter((m) => access[m] === "ready"), on = picked[key] ?? open;
              return (
                <li key={key} className="flex flex-wrap items-center gap-3 py-3">
                  <Face {...o} />
                  <div className="min-w-0 flex-1 basis-40">
                    <div className="truncate text-sm font-semibold"><bdi>{o.name}</bdi></div>
                    <div className="text-xs text-muted">{t(`k_${o.kind}`)}</div>
                    {!open.length && o.missing.length > 0 && <p className="mt-1 text-xs text-amber-900 [overflow-wrap:anywhere]">{t("offerMissing", { list: o.missing.join("، ") })}</p>}
                  </div>
                  <fieldset className="flex gap-4 text-sm">
                    <legend className="sr-only">{t("modules")}</legend>
                    {open.map((m) => (
                      <label key={m} className="flex items-center gap-1.5">
                        <input type="checkbox" checked={on.includes(m)} onChange={() => setPicked({ ...picked, [key]: on.includes(m) ? on.filter((x) => x !== m) : [...on, m] })} className="h-4 w-4 accent-brand" />
                        {t(`mod_${m}`)}
                      </label>
                    ))}
                  </fieldset>
                  <button type="button" disabled={busy || demo || !on.length} className={btnCls} onClick={() => run(() => linkAction(o.connectionId, o.kind, o.id, on), t("linked", { name: o.name }))}>{t("link")}</button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Attempts rows={attempts} open={!!last} />
    </div>
  );
}
