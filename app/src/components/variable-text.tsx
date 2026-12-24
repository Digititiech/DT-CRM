"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { VARIABLE_KEYS } from "@/lib/templates/variables";

/**
 * A text box with a row of variable chips under it. A click puts the variable
 * (e.g. {{contact.name}}) where the cursor is. Works inside a plain form
 * (name/defaultValue) or controlled (value/onChange).
 */
export function VariableText({
  name,
  defaultValue,
  value,
  onChange,
  rows = 3,
  dir,
  label,
  extra = [],
  className = "",
}: {
  name?: string;
  defaultValue?: string;
  value?: string;
  onChange?: (v: string) => void;
  rows?: number;
  dir?: "ltr" | "rtl";
  label: string;
  extra?: { token: string; label: string }[];
  className?: string;
}) {
  const t = useTranslations("variables");
  const box = useRef<HTMLTextAreaElement>(null);
  const [inner, setInner] = useState(defaultValue ?? "");
  const text = value ?? inner;
  const set = (v: string) => (onChange ? onChange(v) : setInner(v));
  const insert = (token: string) => {
    const el = box.current;
    const at = el ? el.selectionStart : text.length;
    const end = el ? el.selectionEnd : text.length;
    const next = text.slice(0, at) + token + text.slice(end);
    set(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };
  const chips = [...VARIABLE_KEYS.map((k) => ({ token: `{{${k}}}`, label: t(k.replace(/\./g, "_")) })), ...extra];
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <textarea
        ref={box}
        name={name}
        aria-label={label}
        rows={rows}
        dir={dir}
        value={text}
        onChange={(e) => set(e.target.value)}
        className="w-full rounded-[10px] border border-line px-3 py-2 text-sm outline-none focus:border-brand"
      />
      <div role="group" aria-label={t("title")} className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-subtle">{t("title")}:</span>
        {chips.map((c) => (
          <button key={c.token} type="button" title={c.token} onClick={() => insert(c.token)} className="rounded-full border border-line bg-background px-2.5 py-0.5 text-xs hover:border-brand hover:text-brand">
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}
