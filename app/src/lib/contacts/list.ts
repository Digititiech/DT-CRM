import { agentContactScope } from "@/lib/visibility";
import { and, asc, desc, eq, exists, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { decodeRules, rulesWhere } from "./rules";

export type ContactView = "all" | "mine" | "unowned" | "following" | "archived";
export type ContactQuery = {
  view?: ContactView;
  q?: string;
  tag?: string | null;
  owner?: string | null;
  number?: string | null;
  activeDays?: number | null;
  sort?: "recent" | "added" | "name";
  /** Advanced rules (base64url JSON, see rules.ts). */
  rules?: string | null;
  page?: number;
  size?: number;
};

const uid = (a: Actor) => (a.kind === "user" ? a.userId : "");
/** Fully qualified, for use inside correlated subqueries (drizzle would write a bare "id"). */
const CID = sql.raw(`"contact"."id"`);

/** Builds the WHERE for a view and filters. What a user may see at all is decided by RLS. */
export function contactWhere(actor: Actor, v: ContactQuery): SQL | undefined {
  return where(actor, v);
}

/** The customers page's query string as a filter (the same keys the page reads). */
export function contactQueryFrom(qs: string): ContactQuery {
  const p = new URLSearchParams(qs);
  const view = (["all", "mine", "unowned", "following", "archived"].includes(p.get("view") ?? "") ? p.get("view") : "all") as ContactView;
  return { view, q: p.get("q") ?? "", tag: p.get("tag") || null, owner: p.get("owner") || null, number: p.get("number") || null, activeDays: Number(p.get("days")) || null, rules: p.get("rules") || null };
}

function where(actor: Actor, v: ContactQuery): SQL | undefined {
  const c: (SQL | undefined)[] = [];
  const view = v.view ?? "all";
  c.push(view === "archived" ? isNotNull(s.contact.archivedAt) : isNull(s.contact.archivedAt));
  c.push(agentContactScope(actor, s.contact.id));
  c.push(eq(s.contact.isGroup, false)); // WhatsApp groups live in the inbox, not in the customers list
  if (view === "mine") c.push(eq(s.contact.ownerUserId, uid(actor)));
  if (view === "unowned") c.push(isNull(s.contact.ownerUserId));
  if (view === "following")
    c.push(exists(sql`(SELECT 1 FROM contact_follower f WHERE f.contact_id = ${CID} AND f.user_id = ${uid(actor)})`));
  const term = (v.q ?? "").trim();
  if (term) {
    const digits = term.replace(/\D/g, "");
    c.push(
      or(
        ilike(s.contact.name, `%${term}%`),
        ilike(s.contact.email, `%${term}%`),
        digits.length >= 3 ? ilike(s.contact.phone, `%${digits}%`) : undefined,
        exists(sql`(SELECT 1 FROM contact_tag ct JOIN tag t ON t.id = ct.tag_id WHERE ct.contact_id = ${CID} AND t.name ILIKE ${`%${term}%`})`),
      ),
    );
  }
  if (v.tag) c.push(exists(sql`(SELECT 1 FROM contact_tag ct WHERE ct.contact_id = ${CID} AND ct.tag_id = ${v.tag})`));
  if (v.owner === "none") c.push(isNull(s.contact.ownerUserId));
  else if (v.owner) c.push(eq(s.contact.ownerUserId, v.owner));
  if (v.number) c.push(exists(sql`(SELECT 1 FROM conversation cv WHERE cv.contact_id = ${CID} AND cv.number_id = ${v.number})`));
  if (v.activeDays) c.push(sql`${s.contact.lastActivityAt} >= now() - make_interval(days => ${v.activeDays})`);
  if (v.rules) c.push(rulesWhere(decodeRules(v.rules)));
  return and(...c);
}

export async function listContactsPage(actor: Actor, v: ContactQuery) {
  const size = Math.min(Math.max(v.size ?? 25, 10), 100);
  const page = Math.max(v.page ?? 1, 1);
  return withActor(actor, async (tx) => {
    const w = where(actor, v);
    const order =
      v.sort === "added" ? [desc(s.contact.createdAt)] : v.sort === "name" ? [asc(s.contact.name)] : [sql`${s.contact.lastActivityAt} desc nulls last`];
    const rows = await tx
      .select({
        id: s.contact.id,
        name: s.contact.name,
        phone: s.contact.phone,
        ownerUserId: s.contact.ownerUserId,
        createdAt: s.contact.createdAt,
        lastActivityAt: s.contact.lastActivityAt,
        dnd: s.contact.dnd,
        line: sql<string | null>`(SELECT n.label FROM conversation cv JOIN whatsapp_number n ON n.id = cv.number_id
                                  WHERE cv.contact_id = ${CID} AND n.status <> 'archive'
                                  ORDER BY cv.last_message_at DESC NULLS LAST LIMIT 1)`,
      })
      .from(s.contact)
      .where(w)
      .orderBy(...order, desc(s.contact.id))
      .limit(size)
      .offset((page - 1) * size);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.contact).where(w);
    const ids = rows.map((r) => r.id);
    const tags = ids.length
      ? await tx
          .select({ contactId: s.contactTag.contactId, name: s.tag.name })
          .from(s.contactTag)
          .innerJoin(s.tag, eq(s.tag.id, s.contactTag.tagId))
          .where(inArray(s.contactTag.contactId, ids))
      : [];
    const byContact = new Map<string, string[]>();
    for (const t of tags) byContact.set(t.contactId, [...(byContact.get(t.contactId) ?? []), t.name]);
    return { rows: rows.map((r) => ({ ...r, tags: byContact.get(r.id) ?? [] })), total: n, page, size, pages: Math.max(1, Math.ceil(n / size)) };
  });
}

/** Counts for the view tabs, in one round trip. */
export async function contactCounts(actor: Actor) {
  return withActor(actor, async (tx) => {
    const me = uid(actor);
    const [r] = await tx
      .select({
        all: sql<number>`count(*) filter (where archived_at is null)::int`,
        mine: sql<number>`count(*) filter (where archived_at is null and owner_user_id = ${me})::int`,
        unowned: sql<number>`count(*) filter (where archived_at is null and owner_user_id is null)::int`,
        archived: sql<number>`count(*) filter (where archived_at is not null)::int`,
      })
      .from(s.contact)
      .where(and(eq(s.contact.isGroup, false), agentContactScope(actor, s.contact.id))); // groups are not customers
    return r;
  });
}

export async function listTags(actor: Actor) {
  return withActor(actor, (tx) =>
    tx
      .select({ id: s.tag.id, name: s.tag.name, n: sql<number>`(SELECT count(*)::int FROM contact_tag ct WHERE ct.tag_id = "tag"."id")` })
      .from(s.tag)
      .orderBy(asc(s.tag.name)),
  );
}

export async function listNumbers(actor: Actor) {
  return withActor(actor, (tx) =>
    tx
      .select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label })
      .from(s.whatsappNumber)
      .where(sql`${s.whatsappNumber.status} <> 'archive'`)
      .orderBy(asc(s.whatsappNumber.label)),
  );
}

/** CSV of the current filter (no paging), for users with the export permission. */
export async function exportContactsCsv(actor: Actor, v: ContactQuery, ownerName: (id: string | null) => string) {
  return withActor(actor, async (tx) => {
    const rows = await tx
      .select({ name: s.contact.name, phone: s.contact.phone, email: s.contact.email, ownerUserId: s.contact.ownerUserId, createdAt: s.contact.createdAt, lastActivityAt: s.contact.lastActivityAt, dnd: s.contact.dnd })
      .from(s.contact)
      .where(where(actor, v))
      .orderBy(desc(s.contact.createdAt))
      .limit(50000);
    const cell = (x: unknown) => {
      const t = x == null ? "" : x instanceof Date ? x.toISOString() : String(x);
      return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? "'" : "") + t.replace(/"/g, '""')}"` : t;
    };
    const head = ["name", "phone", "email", "owner", "created", "last_activity", "dnd"];
    const body = rows.map((r) => [r.name, r.phone, r.email, ownerName(r.ownerUserId), r.createdAt, r.lastActivityAt, r.dnd ? "yes" : ""].map(cell).join(","));
    return "\uFEFF" + [head.join(","), ...body].join("\n");
  });
}
