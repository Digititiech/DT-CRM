"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { createFlowAction, flowSettingsAction, toggleFlowAction } from "./actions";

export function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative h-[26px] w-11 shrink-0 rounded-full transition ${on ? "bg-brand" : "bg-gray-300"} disabled:opacity-60`}>
      <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white transition-all ${on ? "end-[3px]" : "start-[3px]"}`} />
    </button>
  );
}

export function FlowToggle({ id, on, disabled, name }: { id: string; on: boolean; disabled: boolean; name: string }) {
  const t = useTranslations("flows");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-end gap-1">
      <Switch
        on={on}
        disabled={disabled || pending}
        label={`${name}: ${on ? t("on") : t("off")}`}
        onChange={(v) => start(async () => {
          const r = await toggleFlowAction(id, v);
          setErr(r.ok ? null : r.error);
          router.refresh();
        })}
      />
      {err && <span role="alert" className="max-w-40 text-end text-xs text-danger">{err}</span>}
    </span>
  );
}

export function NewFlow({ preset, label, help, primary }: { preset: string | null; label: string; help?: string; primary?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const go = () => start(async () => {
    const r = await createFlowAction(preset);
    if (r.ok) router.push(`/settings/flows/${r.id}`);
    else setErr(r.error);
  });
  if (primary)
    return (
      <button type="button" onClick={go} disabled={pending} className="flex h-10 items-center gap-1.5 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-60">
        <Icon name="plus" size={16} />
        {label}
        {err && <span role="alert">: {err}</span>}
      </button>
    );
  return (
    <button type="button" onClick={go} disabled={pending} className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-brand-soft disabled:opacity-60">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{label}</span>
        <span className="text-sm text-muted">{help}</span>
        {err && <span role="alert" className="text-sm text-danger">{err}</span>}
      </span>
      <Icon name="plus" size={18} />
    </button>
  );
}

export function SettingsPanel({ initial, disabled }: { initial: { paused: boolean; dailyCap: number }; disabled: boolean }) {
  const t = useTranslations("flows");
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [cap, setCap] = useState(String(initial.dailyCap));
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (p: { paused?: boolean; dailyCap?: number }) => start(async () => {
    const r = await flowSettingsAction(p);
    if (r.ok) {
      setV(r.settings);
      setCap(String(r.settings.dailyCap));
      setMsg(t("saved"));
      router.refresh();
    } else setMsg(r.error);
  });
  return (
    <section className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <p className="font-semibold">{t("cap")}</p>
          <p className="text-sm text-muted">{t("capHelp")}</p>
        </div>
        <div className="flex gap-2">
          <input type="number" min={1} max={50} inputMode="numeric" aria-label={t("cap")} value={cap} disabled={disabled} onChange={(e) => setCap(e.target.value)} className="h-10 w-16 rounded-[10px] border border-line px-2 text-center" />
          <button type="button" disabled={disabled || pending || cap === String(v.dailyCap)} onClick={() => save({ dailyCap: Number(cap) })} className="h-10 rounded-[10px] border border-line px-3 text-sm font-semibold disabled:opacity-50">{t("save")}</button>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <p className="font-semibold">{t("pauseAll")}</p>
          <p className="text-sm text-muted">{t("pauseAllHelp")}</p>
        </div>
        <Switch on={v.paused} disabled={disabled || pending} label={t("pauseAll")} onChange={(paused) => save({ paused })} />
      </div>
      {msg && <p role="status" className="text-sm text-muted">{msg}</p>}
    </section>
  );
}
