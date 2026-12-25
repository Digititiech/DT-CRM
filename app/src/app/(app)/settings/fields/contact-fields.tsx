"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { FieldsEditor, readFieldOptions, type EditField } from "@/components/fields-editor";
import { saveContactFieldsAction } from "./actions";

export function ContactFields({ initial, usage, hidden }: { initial: EditField[]; usage: Record<string, number>; hidden: { key: string; name: string; n: number }[] }) {
  const t = useTranslations("settings.fieldsPage");
  const [fields, setFields] = useState(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const list = readFieldOptions(new FormData(e.currentTarget), fields);
        start(async () => {
          const r = await saveContactFieldsAction(list);
          setMsg(r.ok ? { ok: true, text: t("saved") } : { ok: false, text: t("error") });
        });
      }}
      className="grid gap-3"
    >
      <FieldsEditor
        pinnable
        fields={fields}
        usage={usage}
        onChange={(f) => {
          setFields(f);
          setMsg(null);
        }}
      />
      {hidden.filter((h) => !fields.some((f) => f.key === h.key)).length > 0 && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <div className="font-semibold">{t("hiddenTitle")}</div>
          <p className="mb-2 text-xs">{t("hiddenHelp")}</p>
          <ul className="flex flex-wrap gap-2">
            {hidden
              .filter((h) => !fields.some((f) => f.key === h.key))
              .map((h) => (
                <li key={h.key}>
                  <button
                    type="button"
                    onClick={() => setFields([...fields, { key: h.key, labelAr: h.name, labelEn: h.name, type: "longtext" }])}
                    className="rounded-full border border-amber-300 bg-white px-3 py-1 text-xs hover:border-brand"
                  >
                    + {h.name} <span className="text-amber-700">({h.n})</span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-60">{pending ? t("saving") : t("save")}</button>
        {msg && <span role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-green-700" : "text-danger"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}
