"use client";
import { useState } from "react";
import { dmyToIso, isoToDmy } from "@/lib/dmy";
import { Icon } from "@/components/icons";

/**
 * A date always shown as dd/mm/yyyy. The browser's own date box follows the device's language instead
 * (mm/dd/yyyy on many), so here the day is typed as text or picked from the calendar button.
 * The form receives yyyy-mm-dd under `name`.
 */
export function DateInput({ name, defaultValue = "", label, calendarLabel, className = "" }: { name: string; defaultValue?: string; label: string; calendarLabel: string; className?: string }) {
  const [iso, setIso] = useState(defaultValue);
  const [text, setText] = useState(isoToDmy(defaultValue));
  return (
    <span dir="ltr" className={`inline-flex items-center gap-1 ${className}`}>
      <input type="hidden" name={name} value={iso} />
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        placeholder="dd/mm/yyyy"
        value={text}
        maxLength={10}
        className="h-8 w-[5.6rem] bg-transparent tabular-nums"
        onChange={(e) => {
          setText(e.target.value);
          const v = dmyToIso(e.target.value);
          if (v) setIso(v);
          else e.stopPropagation(); // half typed: nothing to apply yet
        }}
        onBlur={() => setText(isoToDmy(iso))}
      />
      <span className="relative flex h-8 w-6 items-center justify-center text-muted">
        <Icon name="calendar" size={15} />
        <input
          type="date"
          tabIndex={-1}
          aria-label={calendarLabel}
          value={iso}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onClick={(e) => {
            try { e.currentTarget.showPicker?.(); } catch { /* the browser opens it by itself */ }
          }}
          onChange={(e) => {
            if (!e.target.value) return e.stopPropagation();
            setIso(e.target.value);
            setText(isoToDmy(e.target.value));
          }}
        />
      </span>
    </span>
  );
}
