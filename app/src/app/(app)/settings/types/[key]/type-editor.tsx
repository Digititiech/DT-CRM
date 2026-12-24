"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { TypeInput } from "@/lib/work/types-admin";
import { saveTypeAction } from "../actions";

type Stage = TypeInput["stages"][number];
type Field = TypeInput["fields"][number];
const FIELD_TYPES = ["text", "longtext", "number", "money", "date", "select", "multiselect", "file", "phone"] as const;
const input = "h-10 w-full min-w-0 rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";
const card = "rounded-[14px] border border-line bg-surface p-5";

/** Move item i by d places. */
const move = <T,>(list: T[], i: number, d: number) => {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

/** Edits one request type: name, stages, fields and how it closes. */
export function TypeEditor({ typeKey, initial, counts }: { typeKey: string | null; initial: TypeInput; counts: Record<string, number> }) {
  const t = useTranslations("settings.workTypes");
  const router = useRouter();
  const [v, setV] = useState<TypeInput>(initial);
  const [moveTo, setMoveTo] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<TypeInput>) => {
    setV((x) => ({ ...x, ...patch }));
    setMsg(null);
  };
  const removed = initial.stages.filter((st) => st.key && !v.stages.some((n) => n.key === st.key) && (counts[st.key] ?? 0) > 0);
  const setStage = (i: number, patch: Partial<Stage>) => set({ stages: v.stages.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const setField = (i: number, patch: Partial<Field>) => set({ fields: v.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const statuses = v.rules.statuses ?? [];
  const toggleStatus = (s: "won" | "lost" | "abandoned", on: boolean) => set({ rules: { ...v.rules, statuses: on ? [...statuses, s] : statuses.filter((x) => x !== s) } });
  const parseOptions = (text: string, prev: Field["options"]) =>
    text
      .split("\n")
      .map((line) => line.split("|").map((x) => x.trim()))
      .filter(([ar]) => ar)
      .map(([ar, en]) => ({ value: prev?.find((o) => o.labelAr === ar)?.value ?? "", labelAr: ar, labelEn: en || ar }));
  const save = (form: HTMLFormElement) => {
    // Lists typed in textareas are read here, so the last keystroke is never lost.
    const data = new FormData(form);
    const fields = v.fields.map((f, i) => (data.has(`opts-${i}`) ? { ...f, options: parseOptions(String(data.get(`opts-${i}`)), f.options) } : f));
    const abandoned = data.has("abandoned") ? String(data.get("abandoned")).split("\n").map((x) => x.trim()).filter(Boolean) : v.rules.abandonedReasons;
    start(async () => {
      const r = await saveTypeAction(typeKey, { ...v, fields, rules: { ...v.rules, abandonedReasons: abandoned }, moveTo });
      if (r.ok) {
        setMsg({ ok: true, text: t("saved") });
        if (!typeKey) router.replace(`/settings/types/${r.key}`);
        else router.refresh();
      } else {
        const m = /^stage has requests:([^:]+):(\d+)$/.exec(r.error);
        setMsg({ ok: false, text: m ? t("err_stageBusy", { n: Number(m[2]) }) : t(`err_${r.field ?? "generic"}`) });
      }
    });
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(e.currentTarget);
      }}
      className="flex max-w-4xl flex-col gap-4"
    >
      <div className="flex items-center gap-3">
        <Link href="/settings/types" className="text-sm text-muted">← {t("title")}</Link>
      </div>
      <h1 className="text-[22px] font-bold">{typeKey ? v.nameAr || t("new") : t("new")}</h1>

      <section className={card}>
        <h2 className="mb-3 text-lg font-semibold">{t("name")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            <span className="font-semibold">{t("nameAr")}</span>
            <input required value={v.nameAr} onChange={(e) => set({ nameAr: e.target.value })} className={input} />
          </label>
          <label className="grid gap-1 text-sm">
            <span className="font-semibold">{t("nameEn")}</span>
            <input dir="ltr" value={v.nameEn} onChange={(e) => set({ nameEn: e.target.value })} className={input} />
          </label>
        </div>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">{t("stages")}</h2>
        <p className="mb-3 text-sm text-muted">{t("stagesHelp")}</p>
        <ol className="flex flex-col gap-2">
          {v.stages.map((st, i) => (
            <li key={st.key ?? `new-${i}`} className="flex flex-wrap items-center gap-2 rounded-xl border border-line-soft p-2">
              <span className="w-6 text-center text-sm text-subtle">{i + 1}</span>
              <input aria-label={`${t("stage")} ${i + 1}: ${t("nameAr")}`} required value={st.nameAr} onChange={(e) => setStage(i, { nameAr: e.target.value })} className={`${input} flex-[2_1_160px]`} />
              <input aria-label={`${t("stage")} ${i + 1}: ${t("nameEn")}`} dir="ltr" value={st.nameEn} onChange={(e) => setStage(i, { nameEn: e.target.value })} className={`${input} flex-[2_1_140px]`} />
              {st.key && <span className="text-xs text-subtle">{t("inStage", { n: counts[st.key] ?? 0 })}</span>}
              <span className="flex gap-1">
                <button type="button" aria-label={t("moveUp")} onClick={() => set({ stages: move(v.stages, i, -1) })} disabled={i === 0} className="rounded-lg border border-line px-2 py-1 text-xs disabled:opacity-30">▲</button>
                <button type="button" aria-label={t("moveDown")} onClick={() => set({ stages: move(v.stages, i, 1) })} disabled={i === v.stages.length - 1} className="rounded-lg border border-line px-2 py-1 text-xs disabled:opacity-30">▼</button>
                <button type="button" aria-label={t("remove")} onClick={() => set({ stages: v.stages.filter((_, j) => j !== i) })} disabled={v.stages.length === 1} className="rounded-lg border border-line px-2 py-1 text-xs text-danger disabled:opacity-30">✕</button>
              </span>
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => set({ stages: [...v.stages, { nameAr: "", nameEn: "" }] })} className="mt-2 text-sm font-semibold text-brand">+ {t("addStage")}</button>
        {removed.length > 0 && (
          <div role="group" aria-label={t("moveRequests")} className="mt-3 grid gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <span className="font-semibold">{t("moveRequests")}</span>
            {removed.map((st) => (
              <label key={st.key} className="flex flex-wrap items-center gap-2">
                {t("movingFrom", { stage: st.nameAr, n: counts[st.key!] ?? 0 })}
                <select required value={moveTo[st.key!] ?? ""} onChange={(e) => setMoveTo((m) => ({ ...m, [st.key!]: e.target.value }))} className={`${input} h-9 w-auto`}>
                  <option value="">{t("chooseStage")}</option>
                  {v.stages.filter((n) => n.key).map((n) => <option key={n.key} value={n.key}>{n.nameAr}</option>)}
                </select>
              </label>
            ))}
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">{t("fields")}</h2>
        <p className="mb-3 text-sm text-muted">{t("fieldsHelp")}</p>
        <div className="flex flex-col gap-3">
          {v.fields.map((f, i) => (
            <div key={f.key ?? `nf-${i}`} className="grid gap-2 rounded-xl border border-line-soft p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input aria-label={`${t("field")} ${i + 1}: ${t("nameAr")}`} required value={f.labelAr} placeholder={t("nameAr")} onChange={(e) => setField(i, { labelAr: e.target.value })} className={`${input} flex-[2_1_160px]`} />
                <input aria-label={`${t("field")} ${i + 1}: ${t("nameEn")}`} dir="ltr" value={f.labelEn} placeholder={t("nameEn")} onChange={(e) => setField(i, { labelEn: e.target.value })} className={`${input} flex-[2_1_140px]`} />
                <select aria-label={`${t("field")} ${i + 1}: ${t("fieldType")}`} value={f.type} onChange={(e) => setField(i, { type: e.target.value as Field["type"] })} className={`${input} w-auto`}>
                  {FIELD_TYPES.map((x) => <option key={x} value={x}>{t(`type_${x}`)}</option>)}
                </select>
                <label className="flex items-center gap-1 text-sm">
                  <input type="checkbox" checked={!!f.required} onChange={(e) => setField(i, { required: e.target.checked })} />
                  {t("required")}
                </label>
                <span className="flex gap-1">
                  <button type="button" aria-label={t("moveUp")} onClick={() => set({ fields: move(v.fields, i, -1) })} disabled={i === 0} className="rounded-lg border border-line px-2 py-1 text-xs disabled:opacity-30">▲</button>
                  <button type="button" aria-label={t("moveDown")} onClick={() => set({ fields: move(v.fields, i, 1) })} disabled={i === v.fields.length - 1} className="rounded-lg border border-line px-2 py-1 text-xs disabled:opacity-30">▼</button>
                  <button type="button" aria-label={t("remove")} onClick={() => set({ fields: v.fields.filter((_, j) => j !== i) })} className="rounded-lg border border-line px-2 py-1 text-xs text-danger">✕</button>
                </span>
              </div>
              {(f.type === "select" || f.type === "multiselect") && (
                <label className="grid gap-1 text-sm">
                  <span className="text-xs text-muted">{t("optionsHelp")}</span>
                  <textarea
                    name={`opts-${i}`}
                    rows={Math.min(8, Math.max(3, (f.options?.length ?? 0) + 1))}
                    defaultValue={(f.options ?? []).map((o) => (o.labelEn && o.labelEn !== o.labelAr ? `${o.labelAr} | ${o.labelEn}` : o.labelAr)).join("\n")}
                    className="rounded-[10px] border border-line px-3 py-2 text-sm outline-none focus:border-brand"
                  />
                </label>
              )}
            </div>
          ))}
        </div>
        <button type="button" onClick={() => set({ fields: [...v.fields, { labelAr: "", labelEn: "", type: "text" }] })} className="mt-2 text-sm font-semibold text-brand">+ {t("addField")}</button>
      </section>

      <section className={card}>
        <h2 className="text-lg font-semibold">{t("closing")}</h2>
        <p className="mb-3 text-sm text-muted">{t("closingHelp")}</p>
        <div className="flex flex-wrap gap-4 text-sm">
          {(["won", "lost", "abandoned"] as const).map((s) => (
            <label key={s} className="flex items-center gap-1.5">
              <input type="checkbox" checked={statuses.includes(s)} onChange={(e) => toggleStatus(s, e.target.checked)} />
              {t(`status_${s}`)}
            </label>
          ))}
        </div>
        {statuses.includes("lost") && (
          <label className="mt-3 flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={!!v.rules.lostNeedsReason} onChange={(e) => set({ rules: { ...v.rules, lostNeedsReason: e.target.checked } })} />
            {t("lostNeedsReason")}
          </label>
        )}
        {statuses.includes("abandoned") && (
          <label className="mt-3 grid gap-1 text-sm">
            <span className="font-semibold">{t("abandonedReasons")}</span>
            <textarea
              name="abandoned"
              rows={4}
              defaultValue={(v.rules.abandonedReasons ?? []).join("\n")}
              className="rounded-[10px] border border-line px-3 py-2 text-sm outline-none focus:border-brand"
            />
            <span className="text-xs text-muted">{t("onePerLine")}</span>
          </label>
        )}
      </section>

      <div className="sticky bottom-16 flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-surface p-3 shadow-sm md:bottom-2">
        <button disabled={pending} className="h-10 rounded-[10px] bg-brand px-6 text-sm font-semibold text-brand-ink disabled:opacity-60">{pending ? t("saving") : t("save")}</button>
        <Link href="/settings/types" className="text-sm text-muted">{t("cancel")}</Link>
        {msg && <span role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-green-700" : "text-danger"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}
