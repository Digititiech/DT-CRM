"use client";
import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { setPushPrefAction, subscribePushAction, unsubscribePushAction } from "./actions";
import type { PushPref } from "@/lib/push/service";

const b64 = (s: string) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const deviceName = () => {
  const u = navigator.userAgent;
  const os = /iPhone|iPad/.test(u) ? "iPhone" : /Android/.test(u) ? "Android" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "Linux";
  const br = /Edg\//.test(u) ? "Edge" : /Chrome\//.test(u) ? "Chrome" : /Firefox\//.test(u) ? "Firefox" : /Safari\//.test(u) ? "Safari" : "";
  return `${os} ${br}`.trim();
};

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

/** Phone/browser push: turn on for this device, and choose which alerts are pushed. */
export function PushSettings({ publicKey, pref, devices }: { publicKey: string; pref: PushPref; devices: number }) {
  const t = useTranslations("notifications.push");
  const [state, setState] = useState<State>("loading");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    (async () => {
      const ios = /iPhone|iPad/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
      let next: State;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) next = ios && !standalone ? "ios-install" : "unsupported";
      else if (Notification.permission === "denied") next = "denied";
      else {
        const reg = await navigator.serviceWorker.register("/sw.js");
        next = (await reg.pushManager.getSubscription()) ? "on" : "off";
      }
      if (alive) setState(next);
    })().catch(() => alive && setState("unsupported"));
    return () => {
      alive = false;
    };
  }, []);

  const turnOn = () =>
    start(async () => {
      setErr(null);
      try {
        if ((await Notification.requestPermission()) !== "granted") return setState("denied");
        const reg = await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) });
        const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
        const r = await subscribePushAction({ endpoint: j.endpoint, keys: j.keys }, deviceName());
        if (!r.ok) throw new Error(r.error);
        setState("on");
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    });
  const turnOff = () =>
    start(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribePushAction(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
    });

  return (
    <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">{t("title")}</h2>
          <p className="text-sm text-muted">{t(`state_${state === "loading" ? "off" : state}`)}{devices > 0 && " · " + t("devices", { n: devices })}</p>
        </div>
        {state === "off" && <button onClick={turnOn} disabled={pending} className="h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-60">{t("turnOn")}</button>}
        {state === "on" && <button onClick={turnOff} disabled={pending} className="h-10 rounded-[10px] border border-line px-4 text-sm font-semibold">{t("turnOff")}</button>}
      </div>
      <label className="flex flex-wrap items-center gap-2 text-sm">
        {t("which")}
        <select
          defaultValue={pref}
          onChange={(e) => start(async () => void (await setPushPrefAction(e.target.value as PushPref)))}
          className="h-9 rounded-[10px] border border-line bg-white px-2"
        >
          {(["all", "important", "off"] as const).map((p) => <option key={p} value={p}>{t(`pref_${p}`)}</option>)}
        </select>
      </label>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
    </section>
  );
}
