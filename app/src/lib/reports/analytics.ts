import { sql, type SQL } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";

/**
 * Manager reports with filters: a date range (Dubai days), an employee, a
 * workflow and a WhatsApp number. Every figure comes with the same figure for
 * the period just before, so a change is visible at a glance.
 */
export type ReportFilter = {
  /** Inclusive start, exclusive end (UTC instants of Dubai midnights). */
  from: Date;
  to: Date;
  employee?: string | null;
  typeKey?: string | null;
  numberId?: string | null;
};

const TZ = "Asia/Dubai";
const DAY = 864e5;

/** Dubai midnight of the day containing `d`. */
export function dubaiDay(d: Date) {
  const s = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return new Date(`${s}T00:00:00+04:00`);
}

export type RangeKey = "today" | "yesterday" | "7d" | "30d" | "90d" | "month" | "lastmonth" | "year" | "custom";

/** The period from the page's query: a preset, or from–to days (yyyy-mm-dd, inclusive). */
export function rangeFrom(p: { range?: string; from?: string; to?: string }, now = new Date()): { key: RangeKey; from: Date; to: Date } {
  const today = dubaiDay(now);
  const tomorrow = new Date(today.getTime() + DAY);
  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  if (p.from && ymd.test(p.from) && (!p.to || ymd.test(p.to))) {
    const from = new Date(`${p.from}T00:00:00+04:00`);
    const to = p.to ? new Date(new Date(`${p.to}T00:00:00+04:00`).getTime() + DAY) : tomorrow;
    if (to > from) return { key: "custom", from, to };
  }
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" }).format(now); // yyyy-mm
  const [y, m] = local.split("-").map(Number);
  const monthStart = (yy: number, mm: number) => new Date(`${yy}-${String(mm).padStart(2, "0")}-01T00:00:00+04:00`);
  switch (p.range) {
    case "today":
      return { key: "today", from: today, to: tomorrow };
    case "yesterday":
      return { key: "yesterday", from: new Date(today.getTime() - DAY), to: today };
    case "7d":
      return { key: "7d", from: new Date(tomorrow.getTime() - 7 * DAY), to: tomorrow };
    case "90d":
      return { key: "90d", from: new Date(tomorrow.getTime() - 90 * DAY), to: tomorrow };
    case "month":
      return { key: "month", from: monthStart(y, m), to: tomorrow };
    case "lastmonth":
      return { key: "lastmonth", from: monthStart(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1), to: monthStart(y, m) };
    case "year":
      return { key: "year", from: new Date(`${y}-01-01T00:00:00+04:00`), to: tomorrow };
    default:
      return { key: "30d", from: new Date(tomorrow.getTime() - 30 * DAY), to: tomorrow };
  }
}

/** The period of the same length just before. */
export function previous(f: ReportFilter): ReportFilter {
  const len = f.to.getTime() - f.from.getTime();
  return { ...f, from: new Date(f.from.getTime() - len), to: f.from };
}

const manager = (a: Actor) => a.kind === "system" || a.role === "admin" || a.role === "manager";
type Tx = Parameters<Parameters<typeof withActor>[1]>[0];
const rows = async <T extends Record<string, unknown>>(tx: Tx, q: SQL) => (await tx.execute<T>(q)).rows;

/** Day buckets (Dubai) between from and to, for time series with no gaps. */
function days(f: ReportFilter) {
  const out: string[] = [];
  for (let t = f.from.getTime(); t < f.to.getTime(); t += DAY) out.push(new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(t)));
  return out;
}
/** Long periods are shown by week (more than 62 days) so bars stay readable. */
function bucketOf(f: ReportFilter): "day" | "week" | "month" {
  const n = (f.to.getTime() - f.from.getTime()) / DAY;
  return n > 400 ? "month" : n > 62 ? "week" : "day";
}
/** Every bucket of the period (Dubai), so empty days and weeks show as zero. */
function keys(f: ReportFilter): string[] {
  const unit = bucketOf(f);
  if (unit === "day") return days(f);
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
  const first = fmt.format(f.from);
  const last = fmt.format(new Date(f.to.getTime() - 1));
  const out: string[] = [];
  const d = new Date(`${first}T12:00:00Z`);
  if (unit === "week") d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // back to Monday, like date_trunc
  else d.setUTCDate(1);
  while (d.toISOString().slice(0, 10) <= last) {
    out.push(d.toISOString().slice(0, 10));
    if (unit === "week") d.setUTCDate(d.getUTCDate() + 7);
    else d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}
function series(f: ReportFilter, got: { d: string; n: number }[]) {
  const map = new Map(got.map((g) => [g.d, Number(g.n)]));
  return keys(f).map((d) => ({ d, n: map.get(d) ?? 0 }));
}
const bucket = (f: ReportFilter, col: SQL) => {
  const unit = bucketOf(f);
  return sql`to_char(date_trunc(${unit}, ${col} AT TIME ZONE ${TZ}), 'YYYY-MM-DD')`;
};

// Filters, as SQL fragments on the usual aliases (w = work_item, c = contact, cv = conversation, m = message).
const inRange = (f: ReportFilter, col: SQL) => sql`${col} >= ${f.from.toISOString()}::timestamptz AND ${col} < ${f.to.toISOString()}::timestamptz`;
const empW = (f: ReportFilter) => (f.employee ? sql`AND w.assignee_user_id = ${f.employee}` : sql``);
const typeW = (f: ReportFilter) => (f.typeKey ? sql`AND w.type_id = (SELECT id FROM work_item_type WHERE key = ${f.typeKey})` : sql``);
const empC = (f: ReportFilter) => (f.employee ? sql`AND c.owner_user_id = ${f.employee} AND NOT c.is_group` : sql`AND NOT c.is_group`);
const numCv = (f: ReportFilter) => (f.numberId ? sql`AND cv.number_id = ${f.numberId}` : sql``);

/** The headline numbers for one period. */
async function kpis(tx: Tx, f: ReportFilter) {
  const [k] = await rows<{
    new_customers: number; inbound: number; outbound: number; chats: number;
    created: number; won: number; lost: number; abandoned: number; close_days: number | null; first_reply_min: number | null;
  }>(tx, sql`
    SELECT
      (SELECT count(*)::int FROM contact c WHERE ${inRange(f, sql`c.created_at`)} ${empC(f)}) AS new_customers,
      (SELECT count(*)::int FROM message m JOIN conversation cv ON cv.id = m.conversation_id JOIN contact c ON c.id = cv.contact_id
        WHERE m.direction = 'in' AND m.kind <> 'note' AND ${inRange(f, sql`m.created_at`)} ${numCv(f)} ${empC(f)}) AS inbound,
      (SELECT count(*)::int FROM message m JOIN conversation cv ON cv.id = m.conversation_id
        WHERE m.direction = 'out' AND m.kind <> 'note' AND m.status IN ('sent','delivered','read') AND ${inRange(f, sql`m.created_at`)} ${numCv(f)}
        ${f.employee ? sql`AND m.sent_by_user_id = ${f.employee}` : sql``}) AS outbound,
      (SELECT count(DISTINCT cv.contact_id)::int FROM message m JOIN conversation cv ON cv.id = m.conversation_id JOIN contact c ON c.id = cv.contact_id
        WHERE m.direction = 'in' AND ${inRange(f, sql`m.created_at`)} ${numCv(f)} ${empC(f)}) AS chats,
      (SELECT count(*)::int FROM work_item w WHERE ${inRange(f, sql`w.created_at`)} ${empW(f)} ${typeW(f)}) AS created,
      (SELECT count(*)::int FROM work_item w WHERE w.status = 'won' AND ${inRange(f, sql`w.closed_at`)} ${empW(f)} ${typeW(f)}) AS won,
      (SELECT count(*)::int FROM work_item w WHERE w.status = 'lost' AND ${inRange(f, sql`w.closed_at`)} ${empW(f)} ${typeW(f)}) AS lost,
      (SELECT count(*)::int FROM work_item w WHERE w.status = 'abandoned' AND ${inRange(f, sql`w.closed_at`)} ${empW(f)} ${typeW(f)}) AS abandoned,
      (SELECT round(avg(greatest(0, extract(epoch FROM w.closed_at - w.created_at) / 86400))::numeric, 1)::float FROM work_item w
        WHERE w.status <> 'open' AND ${inRange(f, sql`w.closed_at`)} ${empW(f)} ${typeW(f)}) AS close_days,
      NULL::float AS first_reply_min`);
  const reply = await firstReply(tx, f);
  return { ...k, first_reply_min: reply.median };
}

/**
 * How fast customers get a human answer: for each customer message that opens
 * a wait (the one before it was not theirs), the time to the next message an
 * employee sent. Median and buckets; per employee who answered.
 */
async function firstReply(tx: Tx, f: ReportFilter) {
  const waits = await rows<{ minutes: number; by: string | null }>(tx, sql`
    WITH m AS (
      SELECT m.id, cv.contact_id, m.created_at, m.direction,
        lag(m.direction) OVER (PARTITION BY cv.contact_id ORDER BY m.created_at) AS prev
      FROM message m JOIN conversation cv ON cv.id = m.conversation_id JOIN contact c ON c.id = cv.contact_id
      WHERE m.kind <> 'note' AND ${inRange(f, sql`m.created_at`)} ${numCv(f)} ${empC(f)}
    )
    SELECT round(extract(epoch FROM r.created_at - m.created_at) / 60)::int AS minutes, r.sent_by_user_id AS by
    FROM m CROSS JOIN LATERAL (
      SELECT o.created_at, o.sent_by_user_id FROM message o JOIN conversation oc ON oc.id = o.conversation_id
      WHERE oc.contact_id = m.contact_id AND o.direction = 'out' AND o.sent_by_user_id IS NOT NULL AND o.kind <> 'note' AND o.created_at > m.created_at
      ORDER BY o.created_at LIMIT 1
    ) r
    WHERE m.direction = 'in' AND (m.prev IS NULL OR m.prev <> 'in')
    LIMIT 20000`);
  const sorted = waits.map((w) => Number(w.minutes)).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : null;
  const edges = [5, 30, 120, 1440];
  const buckets = [0, 0, 0, 0, 0];
  for (const v of sorted) buckets[edges.findIndex((e) => v < e) === -1 ? 4 : edges.findIndex((e) => v < e)]++;
  const byUser = new Map<string, number[]>();
  for (const w of waits) if (w.by) byUser.set(w.by, [...(byUser.get(w.by) ?? []), Number(w.minutes)]);
  const medianOf = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  return { median, n: sorted.length, buckets, byUser: new Map([...byUser].map(([k, xs]) => [k, { median: medianOf(xs), n: xs.length }])) };
}

export async function overviewReport(actor: Actor, f: ReportFilter) {
  if (!manager(actor)) throw new Error("not allowed");
  return withActor(actor, async (tx) => {
    const [now, before] = [await kpis(tx, f), await kpis(tx, previous(f))];
    const customers = await rows<{ d: string; n: number }>(tx, sql`SELECT ${bucket(f, sql`c.created_at`)} AS d, count(*)::int AS n FROM contact c WHERE ${inRange(f, sql`c.created_at`)} ${empC(f)} GROUP BY 1 ORDER BY 1`);
    const cards = await rows<{ d: string; n: number }>(tx, sql`SELECT ${bucket(f, sql`w.created_at`)} AS d, count(*)::int AS n FROM work_item w WHERE ${inRange(f, sql`w.created_at`)} ${empW(f)} ${typeW(f)} GROUP BY 1 ORDER BY 1`);
    const inbound = await rows<{ d: string; n: number }>(tx, sql`SELECT ${bucket(f, sql`m.created_at`)} AS d, count(*)::int AS n FROM message m JOIN conversation cv ON cv.id = m.conversation_id JOIN contact c ON c.id = cv.contact_id WHERE m.direction = 'in' AND m.kind <> 'note' AND ${inRange(f, sql`m.created_at`)} ${numCv(f)} ${empC(f)} GROUP BY 1 ORDER BY 1`);
    return { now, before, unit: bucketOf(f), trend: { customers: series(f, customers), cards: series(f, cards), inbound: series(f, inbound) } };
  });
}

export async function workflowReport(actor: Actor, f: ReportFilter) {
  if (!manager(actor)) throw new Error("not allowed");
  return withActor(actor, async (tx) => {
    const byType = await rows<{ key: string; name_ar: string; name_en: string; created: number; won: number; lost: number; abandoned: number; open_now: number; stale: number; close_days: number | null }>(tx, sql`
      SELECT t.key, t.name_ar, t.name_en,
        count(w.id) FILTER (WHERE ${inRange(f, sql`w.created_at`)})::int AS created,
        count(w.id) FILTER (WHERE w.status = 'won' AND ${inRange(f, sql`w.closed_at`)})::int AS won,
        count(w.id) FILTER (WHERE w.status = 'lost' AND ${inRange(f, sql`w.closed_at`)})::int AS lost,
        count(w.id) FILTER (WHERE w.status = 'abandoned' AND ${inRange(f, sql`w.closed_at`)})::int AS abandoned,
        count(w.id) FILTER (WHERE w.status = 'open' AND w.archived_at IS NULL)::int AS open_now,
        count(w.id) FILTER (WHERE w.status = 'open' AND w.archived_at IS NULL AND w.last_activity_at < now() - interval '3 days')::int AS stale,
        round(avg(greatest(0, extract(epoch FROM w.closed_at - w.created_at) / 86400)) FILTER (WHERE w.status <> 'open' AND ${inRange(f, sql`w.closed_at`)})::numeric, 1)::float AS close_days
      FROM work_item_type t LEFT JOIN work_item w ON w.type_id = t.id ${empW(f)}
      WHERE t.active ${f.typeKey ? sql`AND t.key = ${f.typeKey}` : sql``}
      GROUP BY t.id ORDER BY t.position`);
    // Open cards per stage of the chosen workflow (or the first one).
    const key = f.typeKey ?? byType[0]?.key;
    const [type] = key ? await rows<{ stages: { key: string; nameAr: string; nameEn: string }[] }>(tx, sql`SELECT stages FROM work_item_type WHERE key = ${key}`) : [];
    const stageRows = key
      ? await rows<{ stage: string; n: number; stale: number }>(tx, sql`
          SELECT w.stage, count(*)::int AS n, count(*) FILTER (WHERE w.last_activity_at < now() - interval '3 days')::int AS stale
          FROM work_item w WHERE w.type_id = (SELECT id FROM work_item_type WHERE key = ${key}) AND w.status = 'open' AND w.archived_at IS NULL ${empW(f)}
          GROUP BY 1`)
      : [];
    const stageMap = new Map(stageRows.map((r) => [r.stage, r]));
    const stages = (type?.stages ?? []).map((st) => ({ key: st.key, nameAr: st.nameAr, nameEn: st.nameEn, n: stageMap.get(st.key)?.n ?? 0, stale: stageMap.get(st.key)?.stale ?? 0 }));
    const reasons = await rows<{ status: string; reason: string; n: number }>(tx, sql`
      SELECT w.status::text AS status, coalesce(nullif(trim(split_part(w.status_reason, ' — ', 1)), ''), '—') AS reason, count(*)::int AS n
      FROM work_item w WHERE w.status IN ('lost','abandoned') AND ${inRange(f, sql`w.closed_at`)} ${empW(f)} ${typeW(f)}
      GROUP BY 1, 2 ORDER BY n DESC LIMIT 12`);
    const created = await rows<{ d: string; n: number }>(tx, sql`SELECT ${bucket(f, sql`w.created_at`)} AS d, count(*)::int AS n FROM work_item w WHERE ${inRange(f, sql`w.created_at`)} ${empW(f)} ${typeW(f)} GROUP BY 1 ORDER BY 1`);
    const closed = await rows<{ d: string; n: number }>(tx, sql`SELECT ${bucket(f, sql`w.closed_at`)} AS d, count(*)::int AS n FROM work_item w WHERE w.status = 'won' AND ${inRange(f, sql`w.closed_at`)} ${empW(f)} ${typeW(f)} GROUP BY 1 ORDER BY 1`);
    const byEmployee = await rows<{ id: string; name: string; open_now: number; stale: number; created: number; won: number; lost: number; close_days: number | null }>(tx, sql`
      SELECT u.id, u.name,
        count(w.id) FILTER (WHERE w.status = 'open' AND w.archived_at IS NULL)::int AS open_now,
        count(w.id) FILTER (WHERE w.status = 'open' AND w.archived_at IS NULL AND w.last_activity_at < now() - interval '3 days')::int AS stale,
        count(w.id) FILTER (WHERE ${inRange(f, sql`w.created_at`)})::int AS created,
        count(w.id) FILTER (WHERE w.status = 'won' AND ${inRange(f, sql`w.closed_at`)})::int AS won,
        count(w.id) FILTER (WHERE w.status IN ('lost','abandoned') AND ${inRange(f, sql`w.closed_at`)})::int AS lost,
        round(avg(greatest(0, extract(epoch FROM w.closed_at - w.created_at) / 86400)) FILTER (WHERE w.status <> 'open' AND ${inRange(f, sql`w.closed_at`)})::numeric, 1)::float AS close_days
      FROM "user" u LEFT JOIN work_item w ON w.assignee_user_id = u.id ${typeW(f)}
      WHERE u.active ${f.employee ? sql`AND u.id = ${f.employee}` : sql``}
      GROUP BY u.id ORDER BY open_now DESC, u.name LIMIT 60`);
    return { byType, stages, stageType: key, reasons, unit: bucketOf(f), created: series(f, created), won: series(f, closed), byEmployee };
  });
}

export async function customerReport(actor: Actor, f: ReportFilter) {
  if (!manager(actor)) throw new Error("not allowed");
  return withActor(actor, async (tx) => {
    const [totals] = await rows<{ total: number; unowned: number; dnd: number; active30: number; archived: number; with_cards: number }>(tx, sql`
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE c.owner_user_id IS NULL)::int AS unowned,
        count(*) FILTER (WHERE c.dnd)::int AS dnd,
        count(*) FILTER (WHERE c.last_activity_at >= now() - interval '30 days')::int AS active30,
        count(*) FILTER (WHERE c.archived_at IS NOT NULL)::int AS archived,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM work_item w WHERE w.contact_id = c.id AND w.status = 'open'))::int AS with_cards
      FROM contact c WHERE true ${empC(f)}`);
    const newPer = await rows<{ d: string; n: number }>(tx, sql`SELECT ${bucket(f, sql`c.created_at`)} AS d, count(*)::int AS n FROM contact c WHERE ${inRange(f, sql`c.created_at`)} ${empC(f)} GROUP BY 1 ORDER BY 1`);
    const bySource = await rows<{ source: string; n: number }>(tx, sql`
      SELECT coalesce(nullif(c.source, ''), '—') AS source, count(*)::int AS n FROM contact c WHERE ${inRange(f, sql`c.created_at`)} ${empC(f)} GROUP BY 1 ORDER BY n DESC LIMIT 10`);
    const byOwner = await rows<{ name: string; total: number; fresh: number; active30: number }>(tx, sql`
      SELECT coalesce(u.name, '—') AS name, count(*)::int AS total,
        count(*) FILTER (WHERE ${inRange(f, sql`c.created_at`)})::int AS fresh,
        count(*) FILTER (WHERE c.last_activity_at >= now() - interval '30 days')::int AS active30
      FROM contact c LEFT JOIN "user" u ON u.id = c.owner_user_id WHERE c.archived_at IS NULL ${empC(f)}
      GROUP BY 1 ORDER BY total DESC LIMIT 40`);
    const byTag = await rows<{ tag: string; n: number }>(tx, sql`
      SELECT t.name AS tag, count(*)::int AS n FROM contact_tag ct JOIN tag t ON t.id = ct.tag_id JOIN contact c ON c.id = ct.contact_id
      WHERE c.archived_at IS NULL ${empC(f)} GROUP BY 1 ORDER BY n DESC LIMIT 10`);
    return { totals, unit: bucketOf(f), newPer: series(f, newPer), bySource, byOwner, byTag };
  });
}

export async function conversationReport(actor: Actor, f: ReportFilter) {
  if (!manager(actor)) throw new Error("not allowed");
  return withActor(actor, async (tx) => {
    const perDay = await rows<{ d: string; inb: number; outb: number }>(tx, sql`
      SELECT ${bucket(f, sql`m.created_at`)} AS d,
        count(*) FILTER (WHERE m.direction = 'in')::int AS inb,
        count(*) FILTER (WHERE m.direction = 'out' AND m.status IN ('sent','delivered','read'))::int AS outb
      FROM message m JOIN conversation cv ON cv.id = m.conversation_id JOIN contact c ON c.id = cv.contact_id
      WHERE m.kind <> 'note' AND ${inRange(f, sql`m.created_at`)} ${numCv(f)} ${empC(f)} GROUP BY 1 ORDER BY 1`);
    const inMap = series(f, perDay.map((r) => ({ d: r.d, n: r.inb })));
    const outMap = series(f, perDay.map((r) => ({ d: r.d, n: r.outb })));
    const byNumber = await rows<{ id: string; label: string; inb: number; outb: number; customers: number }>(tx, sql`
      SELECT n.id, n.label,
        count(m.id) FILTER (WHERE m.direction = 'in')::int AS inb,
        count(m.id) FILTER (WHERE m.direction = 'out' AND m.status IN ('sent','delivered','read'))::int AS outb,
        count(DISTINCT cv.contact_id) FILTER (WHERE m.direction = 'in')::int AS customers
      FROM whatsapp_number n JOIN conversation cv ON cv.number_id = n.id JOIN contact c ON c.id = cv.contact_id
      JOIN message m ON m.conversation_id = cv.id AND m.kind <> 'note' AND ${inRange(f, sql`m.created_at`)}
      WHERE true ${numCv(f)} ${empC(f)} GROUP BY n.id ORDER BY inb DESC`);
    // When customers write: weekday × hour (Dubai).
    const heat = await rows<{ dow: number; h: number; n: number }>(tx, sql`
      SELECT extract(dow FROM m.created_at AT TIME ZONE ${TZ})::int AS dow, extract(hour FROM m.created_at AT TIME ZONE ${TZ})::int AS h, count(*)::int AS n
      FROM message m JOIN conversation cv ON cv.id = m.conversation_id JOIN contact c ON c.id = cv.contact_id
      WHERE m.direction = 'in' AND ${inRange(f, sql`m.created_at`)} ${numCv(f)} ${empC(f)} GROUP BY 1, 2`);
    const [waiting] = await rows<{ n: number; over1h: number }>(tx, sql`
      SELECT count(*)::int AS n, count(*) FILTER (WHERE last_at < now() - interval '1 hour')::int AS over1h FROM (
        SELECT c.id, l.created_at AS last_at, l.direction AS last_dir
        FROM (SELECT DISTINCT cv.contact_id FROM conversation cv JOIN contact c ON c.id = cv.contact_id WHERE cv.last_message_at >= now() - interval '7 days' ${numCv(f)} ${empC(f)}) c0
        JOIN contact c ON c.id = c0.contact_id
        CROSS JOIN LATERAL (SELECT m.created_at, m.direction FROM conversation o JOIN message m ON m.conversation_id = o.id WHERE o.contact_id = c.id AND m.kind <> 'note' ORDER BY m.created_at DESC LIMIT 1) l
      ) x WHERE last_dir = 'in'`);
    const reply = await firstReply(tx, f);
    return { unit: bucketOf(f), inbound: inMap, outbound: outMap, byNumber, heat, waiting, reply: { median: reply.median, n: reply.n, buckets: reply.buckets } };
  });
}

/** The team: per employee, conversations, replies, speed, cards and tasks. */
export async function teamReport(actor: Actor, f: ReportFilter) {
  if (!manager(actor)) throw new Error("not allowed");
  return withActor(actor, async (tx) => {
    const people = await rows<{ id: string; name: string; sent: number; chats: number; won: number; lost: number; open_now: number; tasks_done: number; tasks_late: number }>(tx, sql`
      SELECT u.id, u.name,
        (SELECT count(*)::int FROM message m JOIN conversation cv ON cv.id = m.conversation_id WHERE m.sent_by_user_id = u.id AND m.direction = 'out' AND m.kind <> 'note' AND ${inRange(f, sql`m.created_at`)} ${numCv(f)}) AS sent,
        (SELECT count(DISTINCT cv.contact_id)::int FROM message m JOIN conversation cv ON cv.id = m.conversation_id WHERE m.sent_by_user_id = u.id AND m.direction = 'out' AND ${inRange(f, sql`m.created_at`)} ${numCv(f)}) AS chats,
        (SELECT count(*)::int FROM work_item w WHERE w.assignee_user_id = u.id AND w.status = 'won' AND ${inRange(f, sql`w.closed_at`)} ${typeW(f)}) AS won,
        (SELECT count(*)::int FROM work_item w WHERE w.assignee_user_id = u.id AND w.status IN ('lost','abandoned') AND ${inRange(f, sql`w.closed_at`)} ${typeW(f)}) AS lost,
        (SELECT count(*)::int FROM work_item w WHERE w.assignee_user_id = u.id AND w.status = 'open' AND w.archived_at IS NULL ${typeW(f)}) AS open_now,
        (SELECT count(*)::int FROM task t WHERE t.assignee_user_id = u.id AND t.status = 'done' AND ${inRange(f, sql`t.done_at`)}) AS tasks_done,
        (SELECT count(*)::int FROM task t WHERE t.assignee_user_id = u.id AND t.status = 'open' AND t.due_at < now()) AS tasks_late
      FROM "user" u WHERE u.active ${f.employee ? sql`AND u.id = ${f.employee}` : sql``} ORDER BY u.name LIMIT 80`);
    const reply = await firstReply(tx, f);
    return people.map((p) => ({ ...p, reply: reply.byUser.get(p.id)?.median ?? null, replies: reply.byUser.get(p.id)?.n ?? 0 }));
  });
}
