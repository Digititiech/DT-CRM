"use client";
import { useEffect, useRef, useState } from "react";
import type { SITE } from "./content";

type T = (typeof SITE)["ar"]["form"];

export function RequestForm({ t, plans, lang, whatsapp, privacy }: { t: T; plans: { key: string; name: string }[]; lang: "ar" | "en"; whatsapp: string | null; privacy: string | null }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ field: string | null; text: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [plan, setPlan] = useState("");
  const said = useRef<HTMLDivElement>(null);
  // "Request this package" links carry the package in the address: #request-pro
  useEffect(() => {
    const read = () => { const m = /^#request-(\w+)$/.exec(location.hash); if (m) { setPlan(m[1]); document.getElementById("request")?.scrollIntoView(); } };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  useEffect(() => { if (done) said.current?.focus(); }, [done]);

  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    setErr(null);
    const q = new URLSearchParams(location.search);
    const via = [q.get("utm_source"), q.get("utm_campaign"), document.referrer && !document.referrer.includes(location.host) ? new URL(document.referrer).hostname : null].filter(Boolean).join(", ");
    const r = await fetch("/api/site/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...f, lang, via }) }).then(async (x) => ({ ok: x.ok, ...(await x.json()) }), () => ({ ok: false, error: "failed" })) as { ok: boolean; error?: string; field?: string };
    setBusy(false);
    if (r.ok) return setDone(f.name.trim().split(/\s+/)[0]);
    setErr({ field: r.field ?? null, text: r.field === "phone" ? t.phoneBad : r.error === "many" ? t.many : t.failed });
  }

  if (done)
    return (
      <div ref={said} tabIndex={-1} role="status" className="st-said">
        <strong>{t.done.replace("{name}", done)}</strong>
        <p>{t.doneP}</p>
      </div>
    );
  return (
    <form onSubmit={send} className="st-form">
      <label>{t.company}<input name="company" required maxLength={120} autoComplete="organization" /></label>
      <label>{t.name}<input name="name" required maxLength={120} autoComplete="name" /></label>
      <label>{t.phone}<input name="phone" required type="tel" dir="ltr" maxLength={40} autoComplete="tel" placeholder="+971" aria-invalid={err?.field === "phone"} aria-describedby={err ? "st-err" : undefined} /></label>
      <label>{t.plan}
        <select name="plan" value={plan} onChange={(e) => setPlan(e.target.value)}>
          <option value="">{t.unsure}</option>
          {plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
        </select>
      </label>
      <label>{t.users}<input name="users" type="number" min={1} max={9999} inputMode="numeric" /></label>
      <label>{t.numbers}<input name="numbers" type="number" min={1} max={999} inputMode="numeric" /></label>
      <label className="wide">{t.note}<textarea name="note" rows={3} maxLength={1500} placeholder={t.notePh} /></label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="st-trap" />
      {err && <p id="st-err" role="alert" className="wide st-err">{err.text}</p>}
      <div className="wide st-send">
        <button disabled={busy} className="st-btn">{busy ? t.sending : t.send}</button>
        {whatsapp && <a href={whatsapp}>{t.direct}</a>}
      </div>
      <p className="wide st-small">{t.privacy} {privacy && <a href={privacy}>{t.privacyLink}</a>}</p>
    </form>
  );
}
