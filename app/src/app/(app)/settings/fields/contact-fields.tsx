"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { FieldsEditor, readFieldOptions, type EditField } from "@/components/fields-editor";
import { saveContactFieldsAction } from "./actions";

export function ContactFields({ initial, usage }: { initial: EditField[]; usage: Record<string, number> }) {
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
        fields={fields}
        usage={usage}
        onChange={(f) => {
          setFields(f);
          setMsg(null);
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-60">{pending ? t("saving") : t("save")}</button>
        {msg && <span role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-green-700" : "text-danger"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}
