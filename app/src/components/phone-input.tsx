"use client";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { COUNTRIES, flag, normalizePhone, splitPhone } from "@/lib/phone/countries";

/**
 * Phone / WhatsApp input with a country-code picker. UAE by default; typing
 * +968… or 00968… switches the country by itself. The form receives the
 * international digits (e.g. 971501551570) under `name`.
 */
export function PhoneInput({
  name,
  defaultValue,
  required,
  defaultDial = "971",
  label,
  className = "",
  onValue,
}: {
  name: string;
  defaultValue?: string | null;
  required?: boolean;
  defaultDial?: string;
  label?: string;
  className?: string;
  onValue?: (digits: string | null) => void;
}) {
  const t = useTranslations("phone");
  const locale = useLocale();
  const start = useMemo(() => splitPhone(defaultValue, defaultDial), [defaultValue, defaultDial]);
  const [dial, setDial] = useState(start.country.dial);
  const [typed, setTyped] = useState(start.national);
  const parsed = typed.trim() ? normalizePhone(typed, dial) : null;
  const digits = parsed?.digits ?? "";
  const bad = typed.trim() !== "" && !parsed;
  const change = (v: string) => {
    setTyped(v);
    const p = v.trim() ? normalizePhone(v, dial) : null;
    // A typed country code moves the picker and leaves the national part.
    if (p?.country && (v.trim().startsWith("+") || v.replace(/\D/g, "").startsWith("00")) && p.country.dial !== dial) {
      setDial(p.country.dial);
      setTyped(p.digits.slice(p.country.dial.length));
    }
    onValue?.(p?.digits ?? null);
  };
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <div dir="ltr" className={`flex h-10 overflow-hidden rounded-[10px] border bg-surface focus-within:border-brand ${bad ? "border-danger" : "border-line"}`}>
        <select
          aria-label={t("country")}
          value={dial}
          onChange={(e) => {
            setDial(e.target.value);
            const p = typed.trim() ? normalizePhone(typed, e.target.value) : null;
            onValue?.(p?.digits ?? null);
          }}
          className="max-w-[7.5rem] shrink-0 border-e border-line bg-line-soft px-2 text-sm outline-none"
        >
          {COUNTRIES.map((c) => (
            <option key={c.iso} value={c.dial}>
              {flag(c.iso)} +{c.dial} {locale === "en" ? c.en : c.ar}
            </option>
          ))}
        </select>
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          aria-label={label ?? t("number")}
          aria-invalid={bad || undefined}
          required={required}
          value={typed}
          onChange={(e) => change(e.target.value)}
          placeholder={dial === "971" ? "50 123 4567" : ""}
          className="min-w-0 flex-1 px-3 outline-none"
        />
      </div>
      <input type="hidden" name={name} value={digits || (bad ? typed : "")} />
      {bad && <span className="text-xs text-danger">{t("invalid")}</span>}
    </div>
  );
}
