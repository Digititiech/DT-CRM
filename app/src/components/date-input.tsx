"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { readDay, writeDay } from "@/lib/dates";
import { useDates } from "@/lib/use-dates";
import { Icon } from "@/components/icons";

type Props = {
  /** The form field; it carries yyyy-mm-dd (with `time`, yyyy-mm-ddThh:mm). */
  name?: string;
  defaultValue?: string;
  /** Controlled use: the same text form, "" when empty. */
  value?: string;
  onChange?: (v: string) => void;
  /** Asks for the hour too. */
  time?: boolean;
  /** Earliest day in the calendar. */
  min?: string;
  label?: string;
  className?: string;
};

/**
 * A date written the company's way (dd-mm-yyyy). The browser's own date box follows the device's language
 * instead (mm/dd/yyyy on many), so the day is typed as text or picked from the calendar button.
 * Use this everywhere; tests/dates.test.ts refuses a bare <input type="date">.
 */
export function DateInput({ name, defaultValue = "", value, onChange, time = false, min, label, className = "" }: Props) {
  const t = useTranslations("dateInput");
  const { format } = useDates();
  const [own, setOwn] = useState(defaultValue);
  const cur = value ?? own;
  const [day, hour] = [cur.slice(0, 10), cur.slice(11, 16)];
  const [typing, setTyping] = useState<string | null>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const set = (d: string, h = hour) => {
    const v = !d ? "" : time ? `${d}T${h || "09:00"}` : d;
    setOwn(v);
    if (hidden.current) hidden.current.value = v; // the form may read it in this same event
    onChange?.(v);
  };
  return (
    <span dir="ltr" className={`inline-flex items-center gap-1 focus-within:border-brand ${className}`}>
      {name && <input ref={hidden} type="hidden" name={name} value={cur} readOnly />}
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        placeholder={format}
        value={typing ?? writeDay(day, format)}
        maxLength={10}
        className="h-8 w-[5.9rem] min-w-0 flex-1 bg-transparent tabular-nums outline-none"
        onChange={(e) => {
          setTyping(e.target.value);
          const v = e.target.value.trim() ? readDay(e.target.value) : "";
          if (v !== null) set(v);
          else e.stopPropagation(); // half typed: nothing to apply yet
        }}
        onBlur={() => setTyping(null)}
      />
      <span className="relative flex h-8 w-6 shrink-0 items-center justify-center text-muted">
        <Icon name="calendar" size={15} />
        <input
          type="date"
          tabIndex={-1}
          aria-label={t("calendar")}
          value={day}
          min={min}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onClick={(e) => {
            try { e.currentTarget.showPicker?.(); } catch { /* the browser opens it by itself */ }
          }}
          onChange={(e) => {
            setTyping(null);
            set(e.target.value);
          }}
        />
      </span>
      {time && <input type="time" aria-label={t("time")} value={hour} disabled={!day} onChange={(e) => day && set(day, e.target.value)} className="h-8 shrink-0 bg-transparent tabular-nums outline-none disabled:opacity-40" />}
    </span>
  );
}
