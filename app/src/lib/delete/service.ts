import { and, count, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { getDb, withActor, withSystem, type Actor, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { messaging } from "@/lib/messaging";

/**
 * Deleting things. Every delete in the app is confirmed by typing the word
 * "حذف" (or "delete"); the server checks it too. Company admins only (RLS).
 * Companies are never deleted directly: archived, then purged after 48 hours.
 */
export const CONFIRM_WORDS = ["حذف", "delete"];
export const COMPANY_GRACE_HOURS = 48;

export function assertConfirmed(word: string) {
  if (!CONFIRM_WORDS.includes(word.trim().toLowerCase())) throw new Error("type the word to confirm");
}

const uid = (a: Actor) => (a.kind === "user" ? a.userId : null);
const admin = (a: Actor) => {
  if (a.kind !== "system" && a.role !== "admin") throw new Error("only a company admin can delete");
};
type Tx = Parameters<Parameters<typeof withActor>[1]>[0];
const log = (tx: Tx, a: Actor, entity: string, entityId: string, data: Record<string, unknown> = {}) =>
  tx.insert(s.auditLog).values({ actorUserId: uid(a), entity, entityId, action: "deleted", data });

/** A workflow card with its notes and watchers. The customer stays. */
export async function deleteWorkItem(actor: Actor, id: string, word: string) {
  assertConfirmed(word);
  admin(actor);
  await withActor(actor, async (tx) => {
    const r = await tx.delete(s.workItem).where(eq(s.workItem.id, id)).returning({ title: s.workItem.title, contactId: s.workItem.contactId });
    if (!r.length) throw new Error("not found");
    await log(tx, actor, "work_item", id, { title: r[0].title, contactId: r[0].contactId });
  });
}

/** A conversation's messages in DT-CRM (not on the customer's phone). The customer stays. */
export async function deleteConversation(actor: Actor, id: string, word: string) {
  assertConfirmed(word);
  admin(actor);
  await withActor(actor, async (tx) => {
    const [{ n }] = await tx.select({ n: count() }).from(s.message).where(eq(s.message.conversationId, id));
    const r = await tx.delete(s.conversation).where(eq(s.conversation.id, id)).returning({ contactId: s.conversation.contactId });
    if (!r.length) throw new Error("not found");
    await log(tx, actor, "conversation", id, { contactId: r[0].contactId, messages: n });
  });
}

/**
 * A WhatsApp number: the device is signed out, and the record becomes a past-number
 * record so its conversations stay readable. A past-number record can then be
 * deleted for good, with its conversations.
 */
export async function deleteNumber(actor: Actor, id: string, word: string) {
  assertConfirmed(word);
  admin(actor);
  const n = await withActor(actor, async (tx) => (await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, id)))[0]);
  if (!n) throw new Error("not found");
  if (n.deletingAt) return "deleting" as const;
  if (n.status !== "archive") {
    if (n.deviceId) await messaging().deleteDevice(n.deviceId).catch(() => undefined);
    await withActor(actor, async (tx) => {
      await tx.delete(s.numberHandler).where(eq(s.numberHandler.numberId, id));
      await tx
        .update(s.whatsappNumber)
        .set({ status: "archive", deviceId: null, phone: null, formerPhone: n.phone, ownerUserId: null, label: `${n.label} (${n.phone ?? "—"})`, lastStatusAt: new Date() })
        .where(eq(s.whatsappNumber.id, id));
      await log(tx, actor, "whatsapp_number", id, { label: n.label, phone: n.phone, kept: "conversations" });
    });
    return "archived" as const;
  }
  // A past-number record can hold tens of thousands of chats: the worker deletes it in batches.
  await withActor(actor, async (tx) => {
    await tx.update(s.whatsappNumber).set({ deletingAt: new Date() }).where(eq(s.whatsappNumber.id, id));
    await log(tx, actor, "whatsapp_number", id, { label: n.label, removed: "record and conversations (in the background)" });
  });
  return "deleting" as const;
}

/** Worker step: removes past-number records marked for deletion, a batch of conversations at a time. */
export async function purgeDeletingNumbers(companyId: string, db?: Db, batch = 200) {
  return withSystem(
    companyId,
    async (tx) => {
      const [n] = await tx.select({ id: s.whatsappNumber.id }).from(s.whatsappNumber).where(isNotNull(s.whatsappNumber.deletingAt)).limit(1);
      if (!n) return 0;
      const ids = (await tx.select({ id: s.conversation.id }).from(s.conversation).where(eq(s.conversation.numberId, n.id)).limit(batch)).map((r) => r.id);
      if (ids.length) {
        await tx.delete(s.conversation).where(inArray(s.conversation.id, ids));
        return ids.length;
      }
      await tx.delete(s.whatsappNumber).where(eq(s.whatsappNumber.id, n.id));
      return 0;
    },
    db,
  );
}

/** A public form; its submissions go with it (the customers and cards they made stay). */
export async function deleteForm(actor: Actor, id: string, word: string) {
  assertConfirmed(word);
  admin(actor);
  await withActor(actor, async (tx) => {
    const r = await tx.delete(s.form).where(eq(s.form.id, id)).returning({ name: s.form.name });
    if (!r.length) throw new Error("not found");
    await log(tx, actor, "form", id, { name: r[0].name });
  });
}

/** A workflow type, only when it has no cards at all (otherwise hide it). */
export async function deleteWorkType(actor: Actor, key: string, word: string) {
  assertConfirmed(word);
  admin(actor);
  await withActor(actor, async (tx) => {
    const [t] = await tx.select().from(s.workItemType).where(eq(s.workItemType.key, key));
    if (!t) throw new Error("not found");
    const [{ n }] = await tx.select({ n: count() }).from(s.workItem).where(eq(s.workItem.typeId, t.id));
    if (n > 0) throw new Error(`this workflow has ${n} cards; hide it instead`);
    await tx.delete(s.workItemType).where(eq(s.workItemType.id, t.id));
    await log(tx, actor, "work_item_type", t.id, { key, name: t.nameAr });
  });
}

/** An employee with no records; one with history is deactivated and handed over instead. */
export async function deleteEmployee(actor: Actor, userId: string, word: string) {
  assertConfirmed(word);
  admin(actor);
  if (uid(actor) === userId) throw new Error("you can't delete yourself");
  await withActor(actor, async (tx) => {
    const [u] = await tx.select().from(s.user).where(eq(s.user.id, userId));
    if (!u) throw new Error("not found");
    const used = await tx.execute<{ n: number }>(sql`
      SELECT (SELECT count(*) FROM contact WHERE owner_user_id = ${userId})
           + (SELECT count(*) FROM work_item WHERE assignee_user_id = ${userId})
           + (SELECT count(*) FROM message WHERE sent_by_user_id = ${userId})
           + (SELECT count(*) FROM whatsapp_number WHERE owner_user_id = ${userId}) AS n`);
    const n = Number(used.rows[0]?.n ?? 0);
    if (n > 0) throw new Error(`this employee has ${n} records; deactivate and hand over instead`);
    await tx.delete(s.user).where(eq(s.user.id, userId));
    await log(tx, actor, "user", userId, { name: u.name, email: u.email });
  });
}

/* ---------- Companies: archive, restore, purge after 48 h (platform admin) ---------- */

type PlatformActor = { platformRole?: string | null; id: string };
const platformAdmin = (p: PlatformActor) => {
  if (p.platformRole !== "admin") throw new Error("forbidden");
};

export async function archiveCompany(by: PlatformActor, companyId: string, word: string, db: Db = getDb(), now = new Date()) {
  assertConfirmed(word);
  platformAdmin(by);
  const purgeAt = new Date(now.getTime() + COMPANY_GRACE_HOURS * 3_600_000);
  const r = await db
    .update(s.company)
    .set({ status: "archived", archivedAt: now, purgeAt })
    .where(and(eq(s.company.id, companyId), sql`${s.company.status} <> 'archived'`))
    .returning({ prev: s.company.status });
  if (!r.length) throw new Error("not found or already archived");
  // Sessions end at once; nobody signs in while archived.
  await db.execute(sql`DELETE FROM session WHERE user_id IN (SELECT id FROM "user" WHERE company_id = ${companyId})`);
  await withSystem(companyId, (tx) => tx.insert(s.auditLog).values({ actorUserId: by.id, entity: "company", entityId: companyId, action: "platform.archived", data: { purgeAt } }), db);
  return purgeAt;
}

export async function restoreCompany(by: PlatformActor, companyId: string, db: Db = getDb()) {
  platformAdmin(by);
  const r = await db
    .update(s.company)
    .set({ status: "active", archivedAt: null, purgeAt: null })
    .where(and(eq(s.company.id, companyId), eq(s.company.status, "archived")))
    .returning({ id: s.company.id });
  if (!r.length) throw new Error("not archived");
  await withSystem(companyId, (tx) => tx.insert(s.auditLog).values({ actorUserId: by.id, entity: "company", entityId: companyId, action: "platform.restored" }), db);
}

/** Worker step: delete companies whose 48 hours are over, with every row (cascade) and their devices. */
export async function purgeArchivedCompanies(db: Db = getDb(), now = new Date()) {
  const due = await db.select({ id: s.company.id, name: s.company.name }).from(s.company).where(and(eq(s.company.status, "archived"), isNotNull(s.company.purgeAt), lte(s.company.purgeAt, now)));
  for (const c of due) {
    const devices = await db.select({ d: s.whatsappNumber.deviceId }).from(s.whatsappNumber).where(and(eq(s.whatsappNumber.companyId, c.id), isNotNull(s.whatsappNumber.deviceId)));
    for (const { d } of devices) if (d) await messaging().deleteDevice(d).catch(() => undefined);
    await db.delete(s.company).where(eq(s.company.id, c.id));
    console.log(`company ${c.id} "${c.name}" purged after the ${COMPANY_GRACE_HOURS} h grace period`);
  }
  return due.length;
}

/** Companies waiting in the bin, newest first. */
export function archivedCompanies(db: Db = getDb()) {
  return db.select().from(s.company).where(eq(s.company.status, "archived")).orderBy(sql`${s.company.archivedAt} desc`);
}
