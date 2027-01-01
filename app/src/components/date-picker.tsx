"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Icon } from "@/components/icons";

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

/**
 * The calendar behind a date box. Our own, because the browser's follows the device's language, not the
 * program's: an Arabic page on an English phone showed an English calendar.
 */
export function DatePicker({ value, today, min, onPick, onClose, anchor }: { value: string; today: string; min?: string; onPick: (day: string) => void; onClose: () => void; anchor: HTMLElement | null }) {
  const t = useTranslations("dateInput");
  const lang = useLocale() === "en" ? "en-GB" : "ar-AE-u-nu-latn";
  const from = value || today;
  const [view, setView] = useState({ y: Number(from.slice(0, 4)), m: Number(from.slice(5, 7)) - 1 });
  const box = useRef<HTMLDivElement>(null);

  // Beside its box, and always whole on the screen (phones, and boxes near an edge).
  useLayoutEffect(() => {
    const r = anchor?.getBoundingClientRect();
    const b = box.current?.getBoundingClientRect();
    if (!r || !b) return;
    const w = document.documentElement.clientWidth;
    const below = r.bottom + 6 + b.height <= window.innerHeight - 8;
    Object.assign(box.current!.style, { left: `${Math.max(8, Math.min(r.right - b.width, w - b.width - 8))}px`, top: `${below ? r.bottom + 6 : Math.max(8, r.top - b.height - 6)}px` });
  }, [anchor]);
  useEffect(() => {
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose(), anchor?.focus());
    const scroll = (e: Event) => !box.current?.contains(e.target as Node) && onClose();
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", key, true);
    window.addEventListener("scroll", scroll, true);
    return () => (document.removeEventListener("pointerdown", out), document.removeEventListener("keydown", key, true), window.removeEventListener("scroll", scroll, true));
  }, [anchor, onClose]);
  useEffect(() => box.current?.querySelector<HTMLButtonElement>("[data-start]")?.focus({ preventScroll: true }), []);

  const move = (n: number) => setView(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (((m + n) % 12) + 12) % 12 }));
  const first = new Date(Date.UTC(view.y, view.m, 1)).getUTCDay();
  const count = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const name = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat(lang, { ...o, timeZone: "UTC" }).format(d);
  const nav = "flex h-10 w-10 items-center justify-center rounded-lg text-lg hover:bg-background";
  return (
    <div
      ref={box}
      role="dialog"
      aria-label={t("calendar")}
      dir={lang.startsWith("ar") ? "rtl" : "ltr"}
      className="fixed z-[80] w-[304px] rounded-xl border border-line bg-surface p-2 text-sm text-foreground shadow-xl"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <button type="button" aria-label={t("prevMonth")} onClick={() => move(-1)} className={nav}><span aria-hidden className="ltr:rotate-90 rtl:-rotate-90"><Icon name="chevron" size={16} /></span></button>
        <span aria-live="polite" className="font-semibold">{name({ month: "long", year: "numeric" }, new Date(Date.UTC(view.y, view.m, 1)))}</span>
        <button type="button" aria-label={t("nextMonth")} onClick={() => move(1)} className={nav}><span aria-hidden className="ltr:-rotate-90 rtl:rotate-90"><Icon name="chevron" size={16} /></span></button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {Array.from({ length: 7 }, (_, d) => <span key={d} className="py-1 text-[11px] text-subtle">{name({ weekday: "narrow" }, new Date(Date.UTC(2027, 0, 3 + d)))}</span>)}
        {Array.from({ length: first }, (_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: count }, (_, i) => {
          const d = iso(view.y, view.m, i + 1);
          const on = d === value;
          return (
            <button
              key={d}
              type="button"
              data-start={d === from || undefined}
              disabled={!!min && d < min}
              aria-pressed={on}
              aria-label={name({ weekday: "long", day: "numeric", month: "long" }, new Date(`${d}T00:00:00Z`))}
              onClick={() => (onPick(d), onClose())}
              className={`flex h-10 items-center justify-center rounded-lg tabular-nums disabled:opacity-30 ${on ? "bg-brand font-semibold text-brand-ink" : d === today ? "border border-brand font-semibold text-brand" : "hover:bg-background"}`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="mt-1 flex justify-between border-t border-line-soft pt-1">
        <button type="button" disabled={!!min && today < min} onClick={() => (onPick(today), onClose())} className="h-9 rounded-lg px-3 font-semibold text-brand hover:bg-background disabled:opacity-40">{t("today")}</button>
        {value && <button type="button" onClick={() => (onPick(""), onClose())} className="h-9 rounded-lg px-3 text-muted hover:bg-background">{t("clear")}</button>}
      </div>
    </div>
  );
}
