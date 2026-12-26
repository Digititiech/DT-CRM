import { and, or, sql, type SQL } from "drizzle-orm";

/**
 * Advanced customer filters: rules on the customer, their custom fields, cards,
 * conversations, forms, tasks and campaigns, joined by "all" or "any". They
 * travel in the page address as `rules=` (base64url JSON), so a filter can be
 * bookmarked and saved as a smart list. Every value is bound, never pasted into SQL.
 */
export type Rule = { f: string; op: string; v?: string; v2?: string };
export type RuleSet = { m: "all" | "any"; r: Rule[] };

const CID = sql.raw(`"contact"."id"`);

export function encodeRules(rs: RuleSet): string {
  return Buffer.from(JSON.stringify(rs), "utf8").toString("base64url");
}
export function decodeRules(s: string | null | undefined): RuleSet | null {
  if (!s) return null;
  try {
    const v = JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as RuleSet;
    if (!v || !Array.isArray(v.r)) return null;
    return { m: v.m === "any" ? "any" : "all", r: v.r.filter((x) => x && typeof x.f === "string" && typeof x.op === "string").slice(0, 20) };
  } catch {
    return null;
  }
}

const num = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const day = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
/** Start of a Dubai day, as SQL. */
const dubai = (d: string) => sql`(${d}::date)::timestamp AT TIME ZONE 'Asia/Dubai'`;

/** A date column compared by the rule's operator. */
function dateRule(col: SQL, op: string, v?: string, v2?: string): SQL | undefined {
  const n = num(v);
  switch (op) {
    case "last": return n != null ? sql`${col} >= now() - make_interval(days => ${n})` : undefined;
    case "older": return n != null ? sql`(${col} IS NULL OR ${col} < now() - make_interval(days => ${n}))` : undefined;
    case "after": return day(v) ? sql`${col} >= ${dubai(day(v)!)}` : undefined;
    case "before": return day(v) ? sql`${col} < ${dubai(day(v)!)}` : undefined;
    case "between": return day(v) && day(v2) ? sql`${col} >= ${dubai(day(v)!)} AND ${col} < ${dubai(day(v2)!)} + interval '1 day'` : undefined;
    case "empty": return sql`${col} IS NULL`;
    case "set": return sql`${col} IS NOT NULL`;
  }
  return undefined;
}

/** A text value compared by the rule's operator. */
function textRule(col: SQL, op: string, v?: string): SQL | undefined {
  const t = (v ?? "").trim();
  switch (op) {
    case "contains": return t ? sql`${col} ILIKE ${`%${t}%`}` : undefined;
    case "not_contains": return t ? sql`coalesce(${col}, '') NOT ILIKE ${`%${t}%`}` : undefined;
    case "is": return sql`lower(coalesce(${col}, '')) = lower(${t})`;
    case "is_not": return sql`lower(coalesce(${col}, '')) <> lower(${t})`;
    case "starts": return t ? sql`${col} ILIKE ${`${t}%`}` : undefined;
    case "empty": return sql`coalesce(${col}, '') = ''`;
    case "set": return sql`coalesce(${col}, '') <> ''`;
  }
  return undefined;
}

function numberRule(col: SQL, op: string, v?: string, v2?: string): SQL | undefined {
  const a = num(v), b = num(v2);
  switch (op) {
    case "eq": return a != null ? sql`${col} = ${a}` : undefined;
    case "gt": return a != null ? sql`${col} > ${a}` : undefined;
    case "lt": return a != null ? sql`${col} < ${a}` : undefined;
    case "between": return a != null && b != null ? sql`${col} BETWEEN ${a} AND ${b}` : undefined;
    case "empty": return sql`${col} IS NULL`;
    case "set": return sql`${col} IS NOT NULL`;
  }
  return undefined;
}

/** One rule as SQL; unknown or incomplete rules are ignored (never widen to "everyone" silently: the caller drops them). */
export function ruleSql(r: Rule): SQL | undefined {
  const { f, op, v, v2 } = r;
  // Customer
  if (f === "name") return textRule(sql`"contact"."name"`, op, v);
  if (f === "phone") return textRule(sql`"contact"."phone"`, op, (v ?? "").replace(/\D/g, ""));
  if (f === "email") return textRule(sql`"contact"."email"`, op, v);
  if (f === "source") return textRule(sql`"contact"."source"`, op, v);
  if (f === "created") return dateRule(sql`"contact"."created_at"`, op, v, v2);
  if (f === "activity") return dateRule(sql`"contact"."last_activity_at"`, op, v, v2);
  if (f === "dnd") return op === "yes" ? sql`"contact"."dnd"` : sql`NOT "contact"."dnd"`;
  if (f === "owner") {
    if (op === "empty") return sql`"contact"."owner_user_id" IS NULL`;
    if (op === "set") return sql`"contact"."owner_user_id" IS NOT NULL`;
    if (!v) return undefined;
    return op === "is_not" ? sql`"contact"."owner_user_id" IS DISTINCT FROM ${v}` : sql`"contact"."owner_user_id" = ${v}`;
  }
  if (f === "follower") {
    if (op === "empty") return sql`NOT EXISTS (SELECT 1 FROM contact_follower x WHERE x.contact_id = ${CID})`;
    if (!v) return undefined;
    return sql`${op === "not" ? sql`NOT ` : sql``}EXISTS (SELECT 1 FROM contact_follower x WHERE x.contact_id = ${CID} AND x.user_id = ${v})`;
  }
  if (f === "tag") {
    if (op === "none") return sql`NOT EXISTS (SELECT 1 FROM contact_tag x WHERE x.contact_id = ${CID})`;
    if (!v) return undefined;
    return sql`${op === "not" ? sql`NOT ` : sql``}EXISTS (SELECT 1 FROM contact_tag x WHERE x.contact_id = ${CID} AND x.tag_id = ${v})`;
  }
  // Custom fields: field.<key>
  if (f.startsWith("field.")) {
    // The operator says how to read the value (the builder offers operators by the field's type).
    const key = f.slice(6);
    const raw = sql`("contact"."custom" ->> ${key})`;
    if (["eq", "gt", "lt", "nbetween"].includes(op)) return numberRule(sql`(CASE WHEN ${raw} ~ '^-?[0-9.]+$' THEN ${raw}::numeric END)`, op === "nbetween" ? "between" : op, v, v2);
    if (["last", "older", "after", "before", "between"].includes(op)) return dateRule(sql`(CASE WHEN ${raw} ~ '^\\d{4}-\\d{2}-\\d{2}' THEN left(${raw}, 10)::date::timestamp AT TIME ZONE 'Asia/Dubai' END)`, op, v, v2);
    if (op === "has" || op === "not_has") {
      if (!v) return undefined;
      return sql`${op === "not_has" ? sql`NOT ` : sql``}coalesce(jsonb_typeof("contact"."custom" -> ${key}) = 'array' AND ("contact"."custom" -> ${key}) ? ${v}, false)`;
    }
    return textRule(raw, op, v);
  }
  // Cards: card.<status>  (v = workflow key or "" for any; v2 = stage)
  if (f === "card") {
    const conds = [sql`w.contact_id = ${CID}`, sql`w.archived_at IS NULL`];
    if (v) conds.push(sql`w.type_id = (SELECT id FROM work_item_type WHERE key = ${v})`);
    if (["open", "won", "lost", "abandoned"].includes(op)) conds.push(sql`w.status = ${op}`);
    if (v2) conds.push(sql`w.stage = ${v2}`);
    const ex = sql`EXISTS (SELECT 1 FROM work_item w WHERE ${sql.join(conds, sql` AND `)})`;
    return op === "none" ? sql`NOT ${ex}` : ex;
  }
  if (f === "card_assignee") {
    if (!v) return undefined;
    return sql`EXISTS (SELECT 1 FROM work_item w WHERE w.contact_id = ${CID} AND w.status = 'open' AND w.assignee_user_id = ${v})`;
  }
  if (f === "card_created") {
    const d = dateRule(sql`w.created_at`, op, v, v2);
    return d ? sql`EXISTS (SELECT 1 FROM work_item w WHERE w.contact_id = ${CID} AND ${d})` : undefined;
  }
  // Conversations
  if (f === "chat_number") {
    if (op === "none") return sql`NOT EXISTS (SELECT 1 FROM conversation cv WHERE cv.contact_id = ${CID})`;
    if (!v) return sql`EXISTS (SELECT 1 FROM conversation cv WHERE cv.contact_id = ${CID})`;
    return sql`${op === "not" ? sql`NOT ` : sql``}EXISTS (SELECT 1 FROM conversation cv WHERE cv.contact_id = ${CID} AND cv.number_id = ${v})`;
  }
  if (f === "last_in") {
    const d = dateRule(sql`(SELECT max(m.created_at) FROM message m JOIN conversation cv ON cv.id = m.conversation_id WHERE cv.contact_id = ${CID} AND m.direction = 'in')`, op, v, v2);
    return d;
  }
  if (f === "last_out") {
    return dateRule(sql`(SELECT max(m.created_at) FROM message m JOIN conversation cv ON cv.id = m.conversation_id WHERE cv.contact_id = ${CID} AND m.direction = 'out' AND m.kind <> 'note')`, op, v, v2);
  }
  if (f === "waiting") {
    const ex = sql`EXISTS (SELECT 1 FROM conversation cv WHERE cv.contact_id = ${CID} AND (SELECT m.direction FROM message m WHERE m.conversation_id = cv.id AND m.kind <> 'note' ORDER BY m.created_at DESC LIMIT 1) = 'in')`;
    return op === "no" ? sql`NOT ${ex}` : ex;
  }
  if (f === "unread") {
    const ex = sql`EXISTS (SELECT 1 FROM conversation cv WHERE cv.contact_id = ${CID} AND cv.unread_count > 0)`;
    return op === "no" ? sql`NOT ${ex}` : ex;
  }
  if (f === "messages") {
    return numberRule(sql`(SELECT count(*) FROM message m JOIN conversation cv ON cv.id = m.conversation_id WHERE cv.contact_id = ${CID} AND m.direction = 'in')`, op, v, v2);
  }
  // Forms: form (v = form id, "" = any form); v2 = days for "last"
  if (f === "form") {
    const conds = [sql`fs.contact_id = ${CID}`];
    if (v) conds.push(sql`fs.form_id = ${v}`);
    if (op === "last" && num(v2) != null) conds.push(sql`fs.created_at >= now() - make_interval(days => ${num(v2)})`);
    const ex = sql`EXISTS (SELECT 1 FROM form_submission fs WHERE ${sql.join(conds, sql` AND `)})`;
    return op === "never" ? sql`NOT ${ex}` : ex;
  }
  // Tasks
  if (f === "task") {
    if (op === "open") return sql`EXISTS (SELECT 1 FROM task t WHERE t.contact_id = ${CID} AND t.status = 'open')`;
    if (op === "late") return sql`EXISTS (SELECT 1 FROM task t WHERE t.contact_id = ${CID} AND t.status = 'open' AND t.due_at < now())`;
    if (op === "none") return sql`NOT EXISTS (SELECT 1 FROM task t WHERE t.contact_id = ${CID} AND t.status = 'open')`;
  }
  // Campaigns: received a campaign (v = campaign id, "" = any)
  if (f === "campaign") {
    const conds = [sql`cr.contact_id = ${CID}`, sql`cr.status IN ('queued','sent')`];
    if (v) conds.push(sql`cr.campaign_id = ${v}`);
    const ex = sql`EXISTS (SELECT 1 FROM campaign_recipient cr WHERE ${sql.join(conds, sql` AND `)})`;
    return op === "never" ? sql`NOT ${ex}` : ex;
  }
  return undefined;
}

/** The whole rule set; incomplete rules are skipped. */
export function rulesWhere(rs: RuleSet | null): SQL | undefined {
  if (!rs?.r.length) return undefined;
  const parts = rs.r.map((r) => ruleSql(r)).filter(Boolean) as SQL[];
  if (!parts.length) return undefined;
  return rs.m === "any" ? or(...parts) : and(...parts);
}

/**
 * The values customers actually have in a field, most used first, so the filter can offer
 * a list instead of free typing (source, and any custom field). Scoped by the caller's RLS.
 */
export async function fieldValues(tx: { execute: (q: SQL) => Promise<{ rows: unknown[] }> }, f: string, limit = 200): Promise<{ value: string; n: number }[]> {
  let q: SQL;
  if (f === "source") q = sql`SELECT "source" AS value, count(*)::int AS n FROM contact WHERE coalesce("source", '') <> '' AND archived_at IS NULL GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT ${limit}`;
  else if (f.startsWith("field.")) {
    const key = f.slice(6);
    q = sql`SELECT value, count(*)::int AS n FROM (
        SELECT CASE WHEN jsonb_typeof(custom -> ${key}) = 'array' THEN e.v ELSE custom ->> ${key} END AS value
        FROM contact
        LEFT JOIN LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(custom -> ${key}) = 'array' THEN custom -> ${key} ELSE '[]'::jsonb END) AS e(v) ON true
        WHERE custom ? ${key} AND archived_at IS NULL
      ) x WHERE coalesce(value, '') <> '' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT ${limit}`;
  } else return [];
  return (await tx.execute(q)).rows as { value: string; n: number }[];
}
