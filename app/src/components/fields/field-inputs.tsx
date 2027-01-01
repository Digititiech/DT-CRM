import { currencySign } from "@/lib/finance/money";
import { useRegion } from "@/lib/use-region";
import { writeDay, type DateFormat } from "@/lib/dates";
import { DateInput } from "@/components/date-input";
import type { FieldDef } from "@/lib/work/defaults";
import type { StoredFile } from "@/lib/work/form";
import { inputCls } from "@/components/ui-classes";
import { PhoneInput } from "@/components/phone-input";

/** Renders inputs for configurable fields. Names are prefixed with f_. */
export function FieldInputs({
  fields,
  values = {},
  locale,
  fileLink,
}: {
  fields: FieldDef[];
  values?: Record<string, unknown>;
  locale: string;
  fileLink?: (fieldKey: string, index: number) => string;
}) {
  const { currency } = useRegion();
  const label = (f: FieldDef) => (locale === "en" ? f.labelEn : f.labelAr);
  const optLabel = (o: { labelAr: string; labelEn: string }) => (locale === "en" ? o.labelEn : o.labelAr);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map((f) => {
        const v = values[f.key];
        const name = `f_${f.key}`;
        const Tag = f.type === "phone" ? "div" : "label";
        const wide = f.type === "longtext" || f.type === "multiselect" || f.type === "file" || f.type === "phone";
        return (
          <Tag key={f.key} className={`block space-y-1 ${wide ? "sm:col-span-2" : ""}`}>
            <span className="text-sm text-muted">
              {label(f)}
              {f.required && " *"}
            </span>
            {f.type === "longtext" && <textarea name={name} rows={3} defaultValue={(v as string) ?? ""} className={inputCls} />}
            {f.type === "text" && <input name={name} defaultValue={(v as string) ?? ""} className={inputCls} />}
            {f.type === "email" && <input name={name} type="email" dir="ltr" defaultValue={(v as string) ?? ""} className={inputCls} />}
            {f.type === "phone" && <PhoneInput name={name} defaultValue={(v as string) ?? ""} label={label(f)} />}
            {(f.type === "number" || f.type === "money") && (
              <div className="flex items-center gap-2">
                <input name={name} type="number" step="any" defaultValue={v == null ? "" : String(v)} dir="ltr" className={inputCls} />
                {f.type === "money" && <span className="text-sm text-muted">{currencySign(currency, locale)}</span>}
              </div>
            )}
            {f.type === "date" && <DateInput name={name} defaultValue={(v as string) ?? ""} className={inputCls} />}
            {f.type === "select" && (
              <select name={name} defaultValue={(v as string) ?? ""} className={inputCls}>
                <option value="">—</option>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>{optLabel(o)}</option>
                ))}
              </select>
            )}
            {f.type === "multiselect" && (
              <span className="flex flex-wrap gap-3 rounded-md border border-line p-2">
                <input type="hidden" name={`${name}__present`} value="1" />
                {f.options?.map((o) => (
                  <span key={o.value} className="flex items-center gap-1 text-sm">
                    <input type="checkbox" name={name} value={o.value} defaultChecked={Array.isArray(v) && v.includes(o.value)} />
                    {optLabel(o)}
                  </span>
                ))}
              </span>
            )}
            {f.type === "file" && (
              <span className="block space-y-1">
                {Array.isArray(v) &&
                  (v as StoredFile[]).map((file, i) => (
                    <a key={i} href={fileLink?.(f.key, i)} target="_blank" className="block text-sm text-brand underline">
                      {file.name}
                    </a>
                  ))}
                <input type="file" name={name} multiple className="text-sm" />
              </span>
            )}
          </Tag>
        );
      })}
    </div>
  );
}

/** Read-only display value for a field (cards, lists). */
export function fieldText(f: FieldDef | undefined, v: unknown, locale: string, dateFormat?: DateFormat, currency = "AED"): string {
  if (!f || v == null || v === "") return "";
  if (f.type === "select") {
    const o = f.options?.find((x) => x.value === v);
    return o ? (locale === "en" ? o.labelEn : o.labelAr) : String(v);
  }
  if (f.type === "multiselect" && Array.isArray(v)) return v.map((x) => fieldText({ ...f, type: "select" }, x, locale)).join("، ");
  if (f.type === "money") return `${Number(v).toLocaleString(locale === "en" ? "en-AE" : "ar-AE")} ${currencySign(currency, locale)}`;
  if (f.type === "date") return writeDay(String(v).slice(0, 10), dateFormat) || String(v);
  if (f.type === "file") return Array.isArray(v) ? `(${v.length})` : "";
  return String(v);
}
