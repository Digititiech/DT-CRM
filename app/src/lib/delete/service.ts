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
 * record so its conversations stay readable. Past-number records themselves are
 * never deleted; linking the same phone again brings their chats back.
 */
export async function deleteNumber(actor: Actor, id: string, word: string) {
  assertConfirmed(word);
  admin(actor);
  const n = await withActor(actor, async (tx) => (await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, id)))[0]);
  if (!n) throw new Error("not found");
  // The history record holds the chats of numbers already deleted; it is never removed.
  if (n.isHistory) throw new Error("the history record cannot be deleted");
  // (owner, 2026-12-27) A deleted number is gone for good: the device is signed out, the row is
  // removed, and its chats move to the company's history record, read by each customer's responsible.
  if (n.deviceId) await messaging().deleteDevice(n.deviceId).catch(() => undefined);
  await withActor(actor, async (tx) => {
    await log(tx, actor, "whatsapp_number", id, { label: n.label, phone: n.phone, chats: "moved to history" });
    await tx.execute(sql`SELECT app.fold_number(${id}::uuid)`);
  });
  return "deleted" as const;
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
  const login = await withActor(actor, async (tx) => {
    const [u] = await tx.select().from(s.user).where(eq(s.user.id, userId));
    if (!u) throw new Error("not found");
    if (u.platformRole) throw new Error("هذا الحساب من فريق المنصة. أزل صلاحية المنصة عنه أولاً من المنصة › المستخدمون.");
    // Live work must be handed over first; history (sent messages, closed cards) keeps their name.
    const used = await tx.execute<{ customers: number; open: number; numbers: number }>(sql`
      SELECT (SELECT count(*)::int FROM contact WHERE owner_user_id = ${userId}) AS customers,
             (SELECT count(*)::int FROM work_item WHERE assignee_user_id = ${userId} AND status = 'open') AS open,
             (SELECT count(*)::int FROM whatsapp_number WHERE owner_user_id = ${userId}) AS numbers`);
    const c = used.rows[0] ?? { customers: 0, open: 0, numbers: 0 };
    if (c.customers + c.open + c.numbers > 0) {
      const parts = [c.customers && `${c.customers} عميل`, c.open && `${c.open} بطاقة مفتوحة`, c.numbers && `${c.numbers} رقم واتساب`].filter(Boolean);
      throw new Error(`لا يمكن حذفه وما زال مسؤولاً عن: ${parts.join("، ")}. انقل عمله إلى زميل من الأسفل أولاً، ثم احذفه.`);
    }
    await tx.update(s.message).set({ senderName: u.name, sentByUserId: null }).where(eq(s.message.sentByUserId, userId));
    await tx.update(s.workItem).set({ formerAssigneeName: u.name, assigneeUserId: null }).where(eq(s.workItem.assigneeUserId, userId));
    await tx.delete(s.user).where(eq(s.user.id, userId));
    await log(tx, actor, "user", userId, { name: u.name, email: u.email });
    return u.loginUserId;
  });
  if (login) await (await import("@/lib/platform/people")).settleLogin(login);
}

/* ---------- Companies: archive, restore, purge after 48 h (platform admin) ---------- */

type PlatformActor = { platformRole?: string | null; id: string };
const platformAdmin = (p: PlatformActor) => {
  if (p.platformRole !== "admin") throw new Error("forbidden");
};

export async function archiveCompany(by: PlatformActor, companyId: string, word: string, db: Db = getDb(), now = new Date()) {
  assertConfirmed(word);
  platformAdmin(by);
  const [op] = await db.select({ x: s.company.isOperator }).from(s.company).where(eq(s.company.id, companyId));
  if (op?.x) throw new Error("the platform's own company cannot be deleted");
  const { getPlatformConfig } = await import("@/lib/platform/config");
  const hours = (await getPlatformConfig(db)).retention.companyPurgeHours || COMPANY_GRACE_HOURS;
  const purgeAt = new Date(now.getTime() + hours * 3_600_000);
  const r = await db
    .update(s.company)
    .set({ status: "archived", archivedAt: now, purgeAt })
    .where(and(eq(s.company.id, companyId), sql`${s.company.status} <> 'archived'`))
    .returning({ prev: s.company.status });
  if (!r.length) throw new Error("not found or already archived");
  // Sessions end at once; nobody signs in while archived.
  await db.execute(sql`DELETE FROM session WHERE user_id IN (SELECT id FROM "user" WHERE company_id = ${companyId})`);
  await withSystem(companyId, (tx) => tx.insert(s.auditLog).values({ actorUserId: by.id, entity: "company", entityId: companyId, action: "platform.archived", data: { purgeAt } }), db);
  await (await import("@/lib/platform/house")).syncTenant(companyId, `حُذفت الشركة ونُقلت إلى المحذوفات؛ تُحذف نهائياً في ${purgeAt.toISOString().slice(0, 10)}.`, db);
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
  await (await import("@/lib/platform/house")).syncTenant(companyId, "استُعيدت الشركة من المحذوفات.", db);
}

/** Worker step: delete companies whose 48 hours are over, with every row (cascade) and their devices. */
export async function purgeArchivedCompanies(db: Db = getDb(), now = new Date()) {
  const due = await db.select({ id: s.company.id, name: s.company.name }).from(s.company).where(and(eq(s.company.status, "archived"), isNotNull(s.company.purgeAt), lte(s.company.purgeAt, now)));
  for (const c of due) {
    const devices = await db.select({ d: s.whatsappNumber.deviceId }).from(s.whatsappNumber).where(and(eq(s.whatsappNumber.companyId, c.id), isNotNull(s.whatsappNumber.deviceId)));
    for (const { d } of devices) if (d) await messaging().deleteDevice(d).catch(() => undefined);
    const { emitPlatformEvent } = await import("@/lib/platform-api/events");
    await emitPlatformEvent("company.purged", { company: { id: c.id, name: c.name } }, db);
    const shared = await db.select({ id: s.user.loginUserId }).from(s.user).where(and(eq(s.user.companyId, c.id), isNotNull(s.user.loginUserId)));
    await db.delete(s.company).where(eq(s.company.id, c.id));
    const { settleLogin } = await import("@/lib/platform/people");
    for (const x of shared) await settleLogin(x.id!, db);
    console.log(`company ${c.id} "${c.name}" purged after its grace period`);
  }
  return due.length;
}

/** Companies waiting in the bin, newest first. */
export function archivedCompanies(db: Db = getDb()) {
  return db.select().from(s.company).where(eq(s.company.status, "archived")).orderBy(sql`${s.company.archivedAt} desc`);
}
