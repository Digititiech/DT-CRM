/**
 * How the program writes and reads dates (owner, 2026-12-30): day first, never the device's own order.
 * Each company picks the form in Settings → General → Region; dd-mm-yyyy unless it chose another.
 * Client-safe.
 */
export const DATE_FORMATS = ["dd-mm-yyyy", "dd/mm/yyyy", "yyyy-mm-dd"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];
export const DEFAULT_DATE_FORMAT: DateFormat = "dd-mm-yyyy";
export const asDateFormat = (v: unknown): DateFormat => (DATE_FORMATS.includes(v as DateFormat) ? (v as DateFormat) : DEFAULT_DATE_FORMAT);

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
/** After an Arabic word a browser would show 28-12-2026 back to front; this invisible mark keeps it in order. */
const LRM = "\u200e";

/** "2026-12-28" → "28-12-2026". Empty for anything that is not a day. */
export function writeDay(iso: string, f: DateFormat = DEFAULT_DATE_FORMAT) {
  const m = ISO.exec(iso);
  if (!m) return "";
  const [, y, mo, d] = m;
  return f === "yyyy-mm-dd" ? iso : f === "dd/mm/yyyy" ? `${d}/${mo}/${y}` : `${d}-${mo}-${y}`;
}

/** What a person typed: 5-1-2027, 05/01/2027, 5.1.2027, 05012027, 2027-01-05, Arabic digits too. Day first. Null when it is not a real day. */
export function readDay(text: string): string | null {
  const s = text.replace(/[\u200e\u200f\u2066-\u2069]/g, "").trim().replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660));
  const back = /^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})$/.exec(s);
  const m = back ? [s, back[3], back[2], back[1]] : (/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(s) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(s));
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/** The calendar day of a moment, in a time zone: "2026-12-28". */
export const isoDay = (at: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

type When = Date | string | number;
export function dates({ format, locale, timeZone }: { format: DateFormat; locale: string; timeZone: string }) {
  const lang = locale === "en" ? "en-US" : "ar-AE-u-nu-latn";
  const iso = (v: When) => (typeof v === "string" && ISO.test(v) ? v : isoDay(new Date(v), timeZone));
  const day = (v: When) => LRM + writeDay(iso(v), format);
  const time = (v: When) => new Intl.DateTimeFormat(lang, { timeZone, hour: "2-digit", minute: "2-digit" }).format(new Date(v));
  const weekday = (v: When, form: "long" | "short" = "long") => new Intl.DateTimeFormat(lang, { timeZone: typeof v === "string" && ISO.test(v) ? "UTC" : timeZone, weekday: form }).format(new Date(v));
  return {
    format,
    /** 28-12-2026 */
    day,
    /** 09:14 ص */
    time,
    /** 28-12-2026 09:14 ص */
    at: (v: When) => `${day(v)} ${time(v)}`,
    /** الاثنين 28-12-2026 */
    long: (v: When) => `${weekday(v)} ${day(v)}`,
    weekday,
  };
}
export type Dates = ReturnType<typeof dates>;
