import { and, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { agentContactScope } from "@/lib/visibility";

/**
 * One search box for everything about a person or a number (order of 2027-01-02, item 8): customers, their chats, cards,
 * tasks, quotes and invoices, grouped. What a person finds is what they could open anyway: each group needs its feature,
 * and the database's own visibility rules decide every row.
 */
export const SEARCH_GROUPS = ["contacts", "chats", "cards", "tasks", "quotes", "invoices"] as const;
export type SearchGroup = (typeof SEARCH_GROUPS)[number];
export type SearchRow = { id: string; title: string; sub: string | null; phone: string | null; status: string | null; amount: string | null; currency: string | null; at: Date | null; href: string };
export type SearchResult = Record<SearchGroup, SearchRow[]>;
/** The feature each group belongs to. */
export const GROUP_FEATURE: Record<SearchGroup, string> = { contacts: "contacts", chats: "inbox", cards: "work", tasks: "tasks", quotes: "finance", invoices: "finance" };
const PER_GROUP = 6;

/** Arabic letters people type either way match each other: أحمد and احمد, فاطمة and فاطمه, هدى and هدي. */
const loose = (word: string) =>
  word
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/[اأإآ]/g, "[اأإآ]")
    .replace(/[هة]/g, "[هة]")
    .replace(/[يىئ]/g, "[يىئ]")
    .replace(/[وؤ]/g, "[وؤ]");

export async function searchAll(actor: Actor, query: string, groups: readonly SearchGroup[]): Promise<SearchResult> {
  const out = Object.fromEntries(SEARCH_GROUPS.map((g) => [g, []])) as unknown as SearchResult;
  const term = query.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).slice(0, 80);
  if (term.length < 2 || !groups.length) return out;
  const on = (g: SearchGroup) => groups.includes(g);
  // "+968 9200 0001", "9200-0001": a number however it is written. Words: every one must be there, in any order.
  const numeric = /^[+\d\s()\-#]+$/.test(term);
  const digits = numeric ? term.replace(/\D/g, "").replace(/^00/, "") : "";
  const words = numeric ? [] : term.split(/\s+/).slice(0, 5).map(loose);
  const says = (col: SQL) => (words.length ? and(...words.map((w) => sql`${col} ~* ${w}`)) : undefined);
  const byPhone = digits.length >= 4;
  return withActor(actor, async (tx: Tx) => {
    const ids = `%${digits}%`;
    const people =
      words.length || byPhone
        ? await tx
            .select({ id: s.contact.id, name: s.contact.name, phone: s.contact.phone, email: s.contact.email, isGroup: s.contact.isGroup, at: s.contact.lastActivityAt, archivedAt: s.contact.archivedAt })
            .from(s.contact)
            .where(and(agentContactScope(actor, s.contact.id), or(says(sql`${s.contact.name}`), byPhone ? sql`${s.contact.phone} LIKE ${ids}` : undefined, byPhone ? sql`${s.contact.id} IN (SELECT cp.contact_id FROM contact_phone cp WHERE cp.phone LIKE ${ids})` : undefined)))
            .orderBy(sql`${s.contact.lastActivityAt} DESC NULLS LAST`)
            .limit(40)
        : [];
    const cid = people.map((p) => p.id);
    const name = (p: { name: string | null; phone: string }) => p.name || `+${p.phone}`;
    const dial = (phone: string) => (/^\d+$/.test(phone) ? phone : null);
    const theirs = (col: SQL) => (cid.length ? sql`${col} IN (${sql.join(cid.map((x) => sql`${x}::uuid`), sql`, `)})` : undefined);

    if (on("contacts")) out.contacts = people.filter((p) => !p.isGroup).slice(0, PER_GROUP).map((p) => ({ id: p.id, title: name(p), sub: p.email, phone: dial(p.phone), status: p.archivedAt ? "archived" : null, amount: null, currency: null, at: p.at, href: `/contacts/${p.id}` }));

    if (on("chats") && cid.length) {
      // One line per customer, whatever numbers they wrote to; only chats this person may open come back.
      const rows = await tx
        .selectDistinctOn([s.conversation.contactId], { id: s.conversation.id, contactId: s.conversation.contactId, at: s.conversation.lastMessageAt })
        .from(s.conversation)
        .where(inArray(s.conversation.contactId, cid))
        .orderBy(s.conversation.contactId, sql`${s.conversation.lastMessageAt} DESC NULLS LAST`);
      const who = new Map(people.map((p) => [p.id, p]));
      out.chats = rows
        .filter((r) => r.at)
        .sort((a, b) => +b.at! - +a.at!)
        .slice(0, PER_GROUP)
        .map((r) => ({ id: r.id, title: name(who.get(r.contactId)!), sub: null, phone: dial(who.get(r.contactId)!.phone), status: null, amount: null, currency: null, at: r.at, href: `/inbox/${r.id}` }));
    }

    if (on("cards")) {
      const ref = digits && digits.length <= 9 ? eq(s.workItem.ref, Number(digits)) : undefined;
      const match = or(ref, theirs(sql`${s.workItem.contactId}`), says(sql`${s.workItem.title}`));
      if (match) {
        const rows = await tx
          .select({ id: s.workItem.id, ref: s.workItem.ref, title: s.workItem.title, status: s.workItem.status, at: s.workItem.updatedAt, type: s.workItemType.nameAr, customer: s.contact.name })
          .from(s.workItem)
          .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
          .innerJoin(s.contact, eq(s.contact.id, s.workItem.contactId))
          .where(and(agentContactScope(actor, s.workItem.contactId), match))
          .orderBy(...(ref ? [sql`(${ref}) DESC`] : []), sql`${s.workItem.status} <> 'open'`, desc(s.workItem.updatedAt))
          .limit(PER_GROUP);
        out.cards = rows.map((r) => ({ id: r.id, title: r.title || r.customer || "", sub: `#${r.ref} · ${r.type}`, phone: null, status: r.status, amount: null, currency: null, at: r.at, href: `/work/item/${r.id}` }));
      }
    }

    if (on("tasks")) {
      const match = or(theirs(sql`${s.task.contactId}`), says(sql`${s.task.title}`));
      if (match) {
        const rows = await tx.select({ t: s.task, customer: s.contact.name }).from(s.task).leftJoin(s.contact, eq(s.contact.id, s.task.contactId)).where(match).orderBy(sql`${s.task.status} <> 'open'`, sql`${s.task.dueAt} ASC NULLS LAST`).limit(PER_GROUP);
        out.tasks = rows.map(({ t, customer }) => ({ id: t.id, title: t.title, sub: customer, phone: null, status: t.status, amount: null, currency: null, at: t.dueAt, href: t.workItemId ? `/work/item/${t.workItemId}?tab=tasks` : t.contactId ? `/contacts/${t.contactId}` : "/tasks" }));
      }
    }

    for (const [g, kind] of [["quotes", "quote"], ["invoices", "invoice"]] as const) {
      if (!on(g)) continue;
      const match = or(sql`${s.finDoc.number} ILIKE ${`%${term.replace(/[%_\\]/g, "\\$&")}%`}`, theirs(sql`${s.finDoc.contactId}`), says(sql`${s.finDoc.buyer}->>'name'`), byPhone ? sql`${s.finDoc.buyer}->>'phone' LIKE ${ids}` : undefined);
      const rows = await tx.select().from(s.finDoc).where(and(eq(s.finDoc.kind, kind), match)).orderBy(desc(s.finDoc.createdAt)).limit(PER_GROUP);
      out[g] = rows.map((d) => ({ id: d.id, title: d.number ?? "", sub: d.buyer.name ?? null, phone: null, status: d.status, amount: d.total, currency: d.currency, at: d.createdAt, href: `/finance/docs/${d.id}` }));
    }
    return out;
  });
}
