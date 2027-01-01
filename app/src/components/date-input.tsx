"use client";
import { useRef, useState } from "react";
import { useTimeZone, useTranslations } from "next-intl";
import { isoDay, readDay, writeDay } from "@/lib/dates";
import { useDates } from "@/lib/use-dates";
import { Icon } from "@/components/icons";
import { DatePicker } from "@/components/date-picker";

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
 * instead (mm/dd/yyyy on many), so the day is typed as text or picked from our own calendar.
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
  const [btn, setBtn] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const text = useRef<HTMLInputElement>(null);
  /** A picked day goes in as if typed, so a form that applies while you type (filters) hears it too. */
  const pick = (d: string) => {
    const el = text.current;
    if (!el) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, writeDay(d, format));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    setTyping(null);
  };
  const timeZone = useTimeZone() ?? "Asia/Dubai";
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
        ref={text}
        type="text"
        inputMode="numeric"
        aria-label={label}
        placeholder={t(format === "dd-mm-yyyy" ? "ph_dash" : format === "dd/mm/yyyy" ? "ph_slash" : "ph_iso")}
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
      <button ref={setBtn} type="button" aria-label={t("calendar")} aria-expanded={open} onClick={(e) => (e.preventDefault(), setOpen((o) => !o))} className="flex h-8 w-7 shrink-0 items-center justify-center text-muted hover:text-brand">
        <Icon name="calendar" size={15} />
      </button>
      {open && <DatePicker value={day} today={isoDay(new Date(), timeZone)} min={min} anchor={btn} onPick={pick} onClose={() => setOpen(false)} />}
      {time && <input type="time" aria-label={t("time")} value={hour} disabled={!day} onChange={(e) => day && set(day, e.target.value)} className="h-8 shrink-0 bg-transparent tabular-nums outline-none disabled:opacity-40" />}
    </span>
  );
}
