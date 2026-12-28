"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { FormFieldDef } from "@/db/schema";
import { Icon } from "@/components/icons";
import { saveFormAction, type FormInput } from "../actions";
import { buildTitle } from "@/lib/work/title";

const TYPES: FormFieldDef["type"][] = ["text", "longtext", "number", "phone", "email", "select", "multiselect", "date", "file", "rating"];
const inp = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";

export function FormBuilder({
  id,
  initial,
  types,
  contactFields,
}: {
  id: string | null;
  initial: FormInput;
  types: { key: string; name: string; fields: { key: string; name: string }[] }[];
  contactFields: { key: string; name: string }[];
}) {
  const t = useTranslations("forms");
  const router = useRouter();
  const [f, setF] = useState<FormInput>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (p: Partial<FormInput>) => setF((x) => ({ ...x, ...p }));
  const type = types.find((x) => x.key === f.createTypeKey);
  const mapOptions = [
    { v: "none", l: t("maps.none") },
    { v: "contact.name", l: t("maps.contact_name") },
    { v: "contact.phone", l: t("maps.contact_phone") },
    { v: "contact.email", l: t("maps.contact_email") },
    ...contactFields.map((c) => ({ v: `contact.custom.${c.key}`, l: `${t("maps.contactField")}: ${c.name}` })),
    ...(type ? [{ v: "item.title", l: t("maps.item_title") }, ...type.fields.map((x) => ({ v: `item.${x.key}`, l: `${t("maps.itemField")}: ${x.name}` }))] : []),
  ];
  const upField = (i: number, p: Partial<FormFieldDef>) => set({ fields: f.fields.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const move = (i: number, d: -1 | 1) => {
    const next = [...f.fields];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    set({ fields: next });
  };
  function save() {
    setErr(null);
    start(async () => {
      const r = await saveFormAction(id, f);
      if (r.ok) router.push("/settings/forms");
      else setErr(r.error);
    });
  }
  const label = (txt: string, el: React.ReactNode) => (
    <label className="grid gap-1 text-sm">
      <span className="font-semibold">{txt}</span>
      {el}
    </label>
  );
  return (
    <div className="flex flex-col gap-4">
      <nav className="flex items-center gap-2 text-[13px] text-gray-600">
        <Link href="/settings/forms">{t("title")}</Link>
        <span aria-hidden>›</span>
        <span>{f.name || t("new")}</span>
      </nav>
      {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err.includes("phone") ? t("builder.needPhone") : err}</p>}
      <section className="grid gap-3 rounded-[14px] border border-line bg-surface p-5 md:grid-cols-2">
        {label(t("builder.name"), <input value={f.name} onChange={(e) => set({ name: e.target.value })} className={inp} />)}
        {label(t("builder.slug"), <input value={f.slug} dir="ltr" placeholder="sales-request" onChange={(e) => set({ slug: e.target.value })} className={inp} />)}
        {label(t("builder.titleAr"), <input value={f.titleAr} onChange={(e) => set({ titleAr: e.target.value })} className={inp} />)}
        {label(t("builder.titleEn"), <input value={f.titleEn} dir="ltr" onChange={(e) => set({ titleEn: e.target.value })} className={inp} />)}
        {label(t("builder.introAr"), <textarea value={f.introAr} rows={2} onChange={(e) => set({ introAr: e.target.value })} className="rounded-[10px] border border-line px-3 py-2 text-sm" />)}
        {label(t("builder.introEn"), <textarea value={f.introEn} rows={2} dir="ltr" onChange={(e) => set({ introEn: e.target.value })} className="rounded-[10px] border border-line px-3 py-2 text-sm" />)}
        {label(
          t("builder.createType"),
          <select value={f.createTypeKey ?? ""} onChange={(e) => set({ createTypeKey: e.target.value || null })} className={inp}>
            <option value="">{t("builder.noItem")}</option>
            {types.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
          </select>,
        )}
        {f.createTypeKey && (
          <div className="flex flex-col gap-1.5 md:col-span-2">
            <span className="text-sm font-semibold">{t("builder.cardTitle")}</span>
            <span className="text-xs text-muted">{t("builder.cardTitleHelp")}</span>
            <input dir="ltr" value={f.cardTitleTemplate ?? ""} placeholder="{phone} | {created}" onChange={(e) => set({ cardTitleTemplate: e.target.value })} className={inp} />
            <div className="flex flex-wrap gap-1.5">
              {[
                ...(["phone", "name", "created", "date", "ref"] as const).map((k) => ({ token: `{${k}}`, label: t(`builder.token_${k}`) })),
                ...f.fields.filter((q) => q.key && q.type !== "file" && q.mapsTo !== "contact.phone" && q.mapsTo !== "contact.name").map((q) => ({ token: `{answer.${q.key}}`, label: q.labelAr || q.key })),
              ].map((x) => (
                <button
                  key={x.token}
                  type="button"
                  onClick={() => {
                    const cur = (f.cardTitleTemplate ?? "").trim();
                    set({ cardTitleTemplate: cur ? `${cur} | ${x.token}` : x.token });
                  }}
                  className="rounded-full border border-line px-2.5 py-1 text-xs hover:border-brand hover:text-brand"
                >
                  + {x.label}
                </button>
              ))}
              {f.cardTitleTemplate && <button type="button" onClick={() => set({ cardTitleTemplate: "" })} className="px-2 text-xs text-muted underline">{t("builder.clear")}</button>}
            </div>
            {f.cardTitleTemplate && (
              <span className="text-sm">
                {t("builder.example")}:{" "}
                <bdi className="font-semibold">
                  {buildTitle({
                    template: f.cardTitleTemplate,
                    contact: { phone: "971501551570", name: "مريم أحمد", email: null, custom: {} },
                    data: {},
                    fields: [],
                    ref: 4182,
                    typeName: type?.name ?? "",
                    stageName: "",
                    createdAt: new Date(),
                    answers: Object.fromEntries(f.fields.map((q) => [q.key, q.options?.[0]?.value ?? (q.type === "rating" ? "5" : q.labelEn || q.labelAr)])),
                    answerFields: f.fields,
                  })}
                </bdi>
              </span>
            )}
          </div>
        )}
        {label(t("builder.tag"), <input value={f.tag ?? ""} onChange={(e) => set({ tag: e.target.value || null })} className={inp} />)}
        {label(
          t("builder.duplicate"),
          <select value={f.duplicateRule ?? ""} onChange={(e) => set({ duplicateRule: e.target.value || null })} className={inp}>
            <option value="">{t("builder.dup_company")}</option>
            {(["phone", "email", "both", "allow"] as const).map((x) => <option key={x} value={x}>{t(`builder.dup_${x}`)}</option>)}
          </select>,
        )}
        {label(t("builder.thanksAr"), <input value={f.thanksAr} onChange={(e) => set({ thanksAr: e.target.value })} className={inp} />)}
        {label(t("builder.thanksEn"), <input value={f.thanksEn} dir="ltr" onChange={(e) => set({ thanksEn: e.target.value })} className={inp} />)}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => set({ active: e.target.checked })} /> {t("builder.active")}</label>
      </section>

      <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-5">
        <h3 className="font-bold">{t("builder.fields")}</h3>
        {f.fields.map((q, i) => (
          <div key={i} className="grid gap-2 rounded-xl border border-line bg-[#F9FAFB] p-3 md:grid-cols-[1fr_1fr_140px_auto]">
            <input aria-label={t("builder.labelAr")} placeholder={t("builder.labelAr")} value={q.labelAr} onChange={(e) => upField(i, { labelAr: e.target.value })} className={inp} />
            <input aria-label={t("builder.labelEn")} placeholder={t("builder.labelEn")} dir="ltr" value={q.labelEn} onChange={(e) => upField(i, { labelEn: e.target.value })} className={inp} />
            <select aria-label={t("builder.type")} value={q.type} onChange={(e) => upField(i, { type: e.target.value as FormFieldDef["type"] })} className={inp}>
              {TYPES.map((x) => <option key={x} value={x}>{t(`types.${x}`)}</option>)}
            </select>
            <div className="flex items-center gap-1">
              <button type="button" aria-label={t("builder.up")} onClick={() => move(i, -1)} className="rounded p-2 text-gray-500 hover:bg-white"><Icon name="chevron" size={14} className="rotate-180" /></button>
              <button type="button" aria-label={t("builder.down")} onClick={() => move(i, 1)} className="rounded p-2 text-gray-500 hover:bg-white"><Icon name="chevron" size={14} /></button>
              <button type="button" aria-label={t("builder.remove")} onClick={() => set({ fields: f.fields.filter((_, j) => j !== i) })} className="rounded p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"><Icon name="close" size={14} /></button>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!q.required} onChange={(e) => upField(i, { required: e.target.checked })} /> {t("builder.required")}</label>
            <label className="flex items-center gap-2 text-sm md:col-span-3">
              <span className="whitespace-nowrap text-gray-600">{t("builder.mapsTo")}</span>
              <select value={q.mapsTo} onChange={(e) => upField(i, { mapsTo: e.target.value })} className={inp}>
                {mapOptions.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </label>
            {(q.type === "select" || q.type === "multiselect") && (
              <label className="grid gap-1 text-sm md:col-span-4">
                <span className="text-gray-600">{t("builder.options")}</span>
                <textarea
                  rows={3}
                  value={(q.options ?? []).map((o) => o.labelAr || o.value).join("\n")}
                  onChange={(e) => upField(i, { options: e.target.value.split("\n").filter((x) => x.trim()).map((x) => ({ value: x.trim(), labelAr: x.trim(), labelEn: x.trim() })) })}
                  className="rounded-[10px] border border-line px-3 py-2"
                />
              </label>
            )}
          </div>
        ))}
        <button type="button" onClick={() => set({ fields: [...f.fields, { key: `q${f.fields.length + 1}`, labelAr: "", labelEn: "", type: "text", mapsTo: "none" }] })} className="self-start rounded-lg border border-dashed border-brand/50 px-3 py-1.5 text-sm text-brand hover:bg-teal-50">{t("builder.addField")}</button>
      </section>
      <div>
        <button type="button" disabled={pending} onClick={save} className="h-11 rounded-[10px] bg-brand px-6 font-semibold text-brand-ink disabled:opacity-50">{t("builder.save")}</button>
      </div>
    </div>
  );
}

