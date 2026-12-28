/** Calendar arithmetic in the company's time zone (client-safe, pure). Days are "YYYY-MM-DD". */
import type { FlowTrigger } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");
export const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const localDay = (tz: string, at = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(at);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** A real day, with the day of the month cut to the month's length (31 → 30 or 28). */
export const dayOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(Math.min(d, daysIn(y, m)))}`;
export const isRealDay = (d: string) => DAY.test(d) && Number(d.slice(8)) <= daysIn(Number(d.slice(0, 4)), Number(d.slice(5, 7)));

/** The instant of a wall-clock time in a zone. */
export function zoned(day: string, time: string, tz: string): Date {
  const want = Date.parse(`${day}T${time}:00Z`);
  let t = want;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    t += want - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  }
  return new Date(t);
}

/** The first time a trigger fires strictly after `after`; null when it never does again. */
export function nextFire(t: FlowTrigger, tz: string, after: Date): Date | null {
  if (t.kind !== "schedule" && t.kind !== "date") return null;
  if (t.kind === "schedule" && t.freq === "once") {
    const at = t.date ? zoned(t.date, t.time, tz) : null;
    return at && at > after ? at : null;
  }
  const start = localDay(tz, after);
  for (let i = 0; i <= 1500; i++) {
    const day = addDays(start, i);
    if (t.kind === "schedule" && !firesOn(t, day)) continue;
    const at = zoned(day, t.time, tz);
    if (at > after) return at;
  }
  return null;
}

function firesOn(t: Extract<FlowTrigger, { kind: "schedule" }>, day: string) {
  const [y, m, d] = day.split("-").map(Number);
  if (t.freq === "daily") return true;
  if (t.freq === "weekly") return (t.weekdays ?? []).includes(new Date(`${day}T12:00:00Z`).getUTCDay());
  if (t.freq === "monthly") return dayOf(y, m, t.day ?? 1) === day && d > 0;
  return m === (t.month ?? 1) && dayOf(y, m, t.day ?? 1) === day;
}
