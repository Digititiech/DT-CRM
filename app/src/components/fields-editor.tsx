"use client";
import { useTranslations } from "next-intl";
import { ConfirmDelete } from "@/components/confirm-delete";
import type { FieldDef } from "@/lib/work/defaults";

/** A field as the editors hold it: key absent until saved. */
export type EditField = Partial<FieldDef> & { labelAr: string; labelEn: string; type: FieldDef["type"] };
const FIELD_TYPES = ["text", "longtext", "number", "money", "date", "select", "multiselect", "file", "phone", "email"] as const;
const input = "h-10 w-full min-w-0 rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";

/** Move item i by d places. */
export const moveItem = <T,>(list: T[], i: number, d: number) => {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

/**
 * Option lists live in textareas named opts-<index> and are read from the
 * form at save time (so the last keystroke is never lost).
 */
export function readFieldOptions(data: FormData, fields: EditField[]): EditField[] {
  return fields.map((f, i) => {
    if (!data.has(`opts-${i}`)) return f;
    const options = String(data.get(`opts-${i}`))
      .split("\n")
      .map((line) => line.split("|").map((x) => x.trim()))
      .filter(([ar]) => ar)
      .map(([ar, en]) => ({ value: f.options?.find((o) => o.labelAr === ar)?.value ?? "", labelAr: ar, labelEn: en || ar }));
    return { ...f, options };
  });
}

/** Add, rename, retype, reorder and remove fields (request types and customer fields). */
export function FieldsEditor({ fields, onChange, usage, pinnable = false }: { fields: EditField[]; onChange: (f: EditField[]) => void; usage?: Record<string, number>; pinnable?: boolean }) {
  const t = useTranslations("settings.workTypes");
  const setField = (i: number, patch: Partial<EditField>) => onChange(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <>
        <div className="flex flex-col gap-3">
          {fields.map((f, i) => (
            <div key={f.key ?? `nf-${i}`} className="grid gap-2 rounded-xl border border-line-soft p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input aria-label={`${t("field")} ${i + 1}: ${t("nameAr")}`} required value={f.labelAr} placeholder={t("nameAr")} onChange={(e) => setField(i, { labelAr: e.target.value })} className={`${input} flex-[2_1_160px]`} />
                <input aria-label={`${t("field")} ${i + 1}: ${t("nameEn")}`} dir="ltr" value={f.labelEn} placeholder={t("nameEn")} onChange={(e) => setField(i, { labelEn: e.target.value })} className={`${input} flex-[2_1_140px]`} />
                <select aria-label={`${t("field")} ${i + 1}: ${t("fieldType")}`} value={f.type} onChange={(e) => setField(i, { type: e.target.value as EditField["type"] })} className={`${input} w-auto`}>
                  {FIELD_TYPES.map((x) => <option key={x} value={x}>{t(`type_${x}`)}</option>)}
                </select>
                <label className="flex items-center gap-1 text-sm">
                  <input type="checkbox" checked={!!f.required} onChange={(e) => setField(i, { required: e.target.checked })} />
                  {t("required")}
                </label>
                {pinnable && (
                  <label className="flex items-center gap-1 text-sm">
                    <input type="checkbox" checked={!!f.pinned} onChange={(e) => setField(i, { pinned: e.target.checked })} />
                    {t("pinned")}
                  </label>
                )}
                {f.key && usage && <span className="text-xs text-subtle">{t("usedBy", { n: usage[f.key] ?? 0 })}</span>}
                <span className="flex gap-1">
                  <button type="button" aria-label={t("moveUp")} onClick={() => onChange(moveItem(fields, i, -1))} disabled={i === 0} className="rounded-lg border border-line px-2 py-1 text-xs disabled:opacity-30">▲</button>
                  <button type="button" aria-label={t("moveDown")} onClick={() => onChange(moveItem(fields, i, 1))} disabled={i === fields.length - 1} className="rounded-lg border border-line px-2 py-1 text-xs disabled:opacity-30">▼</button>
                  <ConfirmDelete
                    variant="icon"
                    refresh={false}
                    action={async () => onChange(fields.filter((_, j) => j !== i))}
                    title={t("removeTitle", { name: f.labelAr || f.key || "" })}
                    body={f.key && usage?.[f.key] ? t("removeUsed", { n: usage[f.key] }) : t("removeBody")}
                  />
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
        <button type="button" onClick={() => onChange([...fields, { labelAr: "", labelEn: "", type: "text" }])} className="mt-2 text-sm font-semibold text-brand">+ {t("addField")}</button>
    </>
  );
}
