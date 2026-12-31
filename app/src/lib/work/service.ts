import { randomUUID } from "node:crypto";
import { contactByPhone } from "@/lib/contacts/lookup";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { emit } from "@/lib/automation/emit";
import { COMPLAINT_WATCHERS_KEY, type FieldDef, type StageDef, type TypeDef } from "./defaults";
import { applyTitleTemplate } from "@/lib/work/title-apply";

export class RuleError extends Error {}

const privileged = (a: Actor) => a.kind === "system" || a.role === "admin" || a.role === "manager";
const actorId = (a: Actor) => (a.kind === "user" ? a.userId : null);

async function audit(tx: Tx, actor: Actor, entity: string, entityId: string, action: string, data: object = {}) {
  await tx.insert(s.auditLog).values({ actorUserId: actorId(actor), entity, entityId, action, data });
}

async function notify(tx: Tx, userIds: (string | null | undefined)[], n: { kind: string; title: string; body?: string; link?: string }, except?: string | null) {
  const ids = [...new Set(userIds.filter((u): u is string => !!u && u !== except))];
  if (ids.length) await tx.insert(s.notification).values(ids.map((userId) => ({ userId, ...n })));
}

export type WorkType = Omit<typeof s.workItemType.$inferSelect, "stages" | "fields" | "rules"> & {
  stages: StageDef[];
  fields: FieldDef[];
  rules: TypeDef["rules"];
};

export async function listTypes(actor: Actor): Promise<WorkType[]> {
  return withActor(actor, async (tx) =>
    (await tx.select().from(s.workItemType).where(eq(s.workItemType.active, true)).orderBy(asc(s.workItemType.position))) as WorkType[],
  );
}

async function typeByKey(tx: Tx, key: string): Promise<WorkType> {
  const [t] = await tx.select().from(s.workItemType).where(eq(s.workItemType.key, key));
  if (!t) throw new RuleError(`unknown type ${key}`);
  return t as WorkType;
}

/* ---------------- contacts ---------------- */

export async function listContacts(actor: Actor, q = "", limit = 50, offset = 0) {
  return withActor(actor, async (tx) => {
    const term = q.trim();
    const digits = term.replace(/\D/g, "");
    const where = term
      ? or(ilike(s.contact.name, `%${term}%`), digits.length >= 3 ? ilike(s.contact.phone, `%${digits}%`) : undefined, ilike(s.contact.email, `%${term}%`))
      : undefined;
    return tx
      .select({ id: s.contact.id, name: s.contact.name, phone: s.contact.phone, ownerUserId: s.contact.ownerUserId, updatedAt: s.contact.updatedAt })
      .from(s.contact)
      .where(where)
      .orderBy(desc(s.contact.updatedAt))
      .limit(limit)
      .offset(offset);
  });
}

export async function getContact(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const [c] = await tx.select().from(s.contact).where(eq(s.contact.id, id));
    if (!c) return null;
    const followers = await tx.select({ userId: s.contactFollower.userId }).from(s.contactFollower).where(eq(s.contactFollower.contactId, id));
    const tags = await tx.select({ id: s.tag.id, name: s.tag.name }).from(s.contactTag).innerJoin(s.tag, eq(s.tag.id, s.contactTag.tagId)).where(eq(s.contactTag.contactId, id));
    // Other phones and mail addresses of the same person, kept when two records were merged.
    const aliases = (await tx.select({ phone: s.contactPhone.phone }).from(s.contactPhone).where(eq(s.contactPhone.contactId, id))).map((x) => x.phone);
    const items = await tx
      .select({ id: s.workItem.id, ref: s.workItem.ref, typeKey: s.workItemType.key, typeName: s.workItemType.nameAr, typeNameEn: s.workItemType.nameEn, title: s.workItem.title, assigneeUserId: s.workItem.assigneeUserId, stage: s.workItem.stage, status: s.workItem.status, archivedAt: s.workItem.archivedAt, createdAt: s.workItem.createdAt })
      .from(s.workItem)
      .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
      .where(eq(s.workItem.contactId, id))
      .orderBy(desc(s.workItem.createdAt));
    const history = privileged(actor)
      ? await tx.select().from(s.auditLog).where(and(eq(s.auditLog.entity, "contact"), eq(s.auditLog.entityId, id))).orderBy(desc(s.auditLog.at)).limit(50)
      : [];
    return { contact: c, followers: followers.map((f) => f.userId), tags, aliases, items, history };
  });
}

export class PhoneTakenError extends Error {
  constructor(public otherId: string) {
    super("phone belongs to another customer");
  }
}

export async function updateContact(actor: Actor, id: string, v: { name?: string | null; email?: string | null; phone?: string | null; custom?: Record<string, unknown> }) {
  return withActor(actor, async (tx) => {
    const [c] = await tx.select().from(s.contact).where(eq(s.contact.id, id));
    if (!c) throw new RuleError("not found");
    const custom = v.custom ? { ...(c.custom as object), ...v.custom } : c.custom;
    let phone = c.phone;
    if (v.phone && v.phone !== c.phone) {
      if (!/^\d{8,15}$/.test(v.phone)) throw new RuleError("invalid phone");
      const other = (await contactByPhone(tx, v.phone))?.contact;
      if (other && other.id !== id) throw new PhoneTakenError(other.id);
      phone = v.phone;
    }
    await tx.update(s.contact).set({ name: v.name ?? c.name, email: v.email ?? c.email, phone, custom, updatedAt: new Date() }).where(eq(s.contact.id, id));
    await audit(tx, actor, "contact", id, "updated", { fields: Object.keys(v.custom ?? {}), name: v.name !== undefined, ...(phone !== c.phone ? { phone: { from: c.phone, to: phone } } : {}) });
  });
}

/** Replaces a customer's tags by name; new names become tags. */
export async function setContactTags(actor: Actor, id: string, names: string[]) {
  const clean = [...new Set(names.map((n) => n.trim()).filter(Boolean))].slice(0, 30);
  return withActor(actor, async (tx) => {
    const [c] = await tx.select({ id: s.contact.id }).from(s.contact).where(eq(s.contact.id, id));
    if (!c) throw new RuleError("not found");
    if (clean.length) await tx.insert(s.tag).values(clean.map((name) => ({ name }))).onConflictDoNothing();
    const tags = clean.length ? await tx.select({ id: s.tag.id }).from(s.tag).where(inArray(s.tag.name, clean)) : [];
    await tx.delete(s.contactTag).where(eq(s.contactTag.contactId, id));
    if (tags.length) await tx.insert(s.contactTag).values(tags.map((t) => ({ contactId: id, tagId: t.id })));
    await audit(tx, actor, "contact", id, "tags", { tags: clean });
  });
}

/** Managers/admins only (also enforced by a database trigger). */
export async function assignOwner(actor: Actor, contactId: string, ownerUserId: string | null) {
  if (!privileged(actor)) throw new RuleError("only managers assign owners");
  return withActor(actor, async (tx) => {
    const [c] = await tx.select().from(s.contact).where(eq(s.contact.id, contactId));
    if (!c) throw new RuleError("not found");
    if (c.ownerUserId === ownerUserId) return;
    await tx.update(s.contact).set({ ownerUserId, updatedAt: new Date() }).where(eq(s.contact.id, contactId));
    await audit(tx, actor, "contact", contactId, "owner_assigned", { from: c.ownerUserId, to: ownerUserId });
    await emit(tx, "contact.owner_assigned", { contactId, from: c.ownerUserId, to: ownerUserId });
    await notify(tx, [ownerUserId], { kind: "contact_assigned", title: "عميل مسند لك", body: c.name ?? `+${c.phone}`, link: `/contacts/${contactId}` }, actorId(actor));
  });
}

export async function setFollowers(actor: Actor, contactId: string, userIds: string[]) {
  return withActor(actor, async (tx) => {
    const [c] = await tx.select().from(s.contact).where(eq(s.contact.id, contactId));
    if (!c) throw new RuleError("not found");
    if (!privileged(actor) && c.ownerUserId !== actorId(actor)) throw new RuleError("only the owner or a manager changes followers");
    await tx.delete(s.contactFollower).where(eq(s.contactFollower.contactId, contactId));
    const ids = [...new Set(userIds)].filter((u) => u !== c.ownerUserId);
    if (ids.length) await tx.insert(s.contactFollower).values(ids.map((userId) => ({ contactId, userId })));
    await audit(tx, actor, "contact", contactId, "followers_set", { users: ids });
  });
}

/** Customers waiting for an owner (the old "Sales Manager" pipeline). */
export async function assignmentQueue(actor: Actor, limit = 100) {
  if (!privileged(actor)) throw new RuleError("managers only");
  return withActor(actor, (tx) =>
    tx
      .select({ id: s.contact.id, name: s.contact.name, phone: s.contact.phone, createdAt: s.contact.createdAt, source: s.contact.source })
      .from(s.contact)
      .where(isNull(s.contact.ownerUserId))
      .orderBy(desc(s.contact.createdAt))
      .limit(limit),
  );
}

/* ---------------- work items ---------------- */

function cleanData(fields: FieldDef[], data: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (!(f.key in data)) continue;
    const v = data[f.key];
    if (v === undefined) continue;
    if (v === "" || v === null) {
      out[f.key] = null;
      continue;
    }
    if (f.type === "select" && f.options && !f.options.some((o) => o.value === v)) throw new RuleError(`invalid ${f.key}`);
    if (f.type === "multiselect") {
      const arr = Array.isArray(v) ? v : [v];
      if (f.options && arr.some((x) => !f.options!.some((o) => o.value === x))) throw new RuleError(`invalid ${f.key}`);
      out[f.key] = arr;
      continue;
    }
    if (f.type === "money" || f.type === "number") {
      const n = Number(v);
      if (!Number.isFinite(n)) throw new RuleError(`invalid ${f.key}`);
      out[f.key] = n;
      continue;
    }
    out[f.key] = v;
  }
  return out;
}

export async function createWorkItem(actor: Actor, v: { typeKey: string; contactId: string; title?: string; data?: Record<string, unknown>; assigneeUserId?: string | null; byName?: string }) {
  return withActor(actor, async (tx) => {
    const type = await typeByKey(tx, v.typeKey);
    const [c] = await tx.select().from(s.contact).where(eq(s.contact.id, v.contactId));
    if (!c) throw new RuleError("contact not found");
    const data = cleanData(type.fields, v.data ?? {});
    for (const f of type.fields) if (f.required && data[f.key] == null) throw new RuleError(`${f.key} is required`);
    // Complaints go to the customer's owner (spec §5.3); admins may pick someone else.
    const assignee = v.assigneeUserId !== undefined && privileged(actor) ? v.assigneeUserId : (c.ownerUserId ?? actorId(actor));
    // Someone from the platform team working inside the company is not in its user list: their name comes with the request.
    const me = actorId(actor);
    const by = me ? (v.byName ?? (await tx.select({ name: s.user.name }).from(s.user).where(eq(s.user.id, me)))[0]?.name ?? null) : null;
    const [item] = await tx
      .insert(s.workItem)
      .values({ typeId: type.id, contactId: c.id, title: v.title?.trim() || null, stage: type.stages[0].key, data, assigneeUserId: assignee, source: me ? "staff" : "automation", createdByUserId: me, createdByName: by })
      .returning();
    const autoTitle = await applyTitleTemplate(tx, item.id);
    if (autoTitle) item.title = autoTitle;
    let watchers: string[] = [];
    if (type.key === "complaint") {
      const [w] = await tx.select().from(s.setting).where(eq(s.setting.key, COMPLAINT_WATCHERS_KEY));
      const map = (w?.value ?? {}) as Record<string, string[]>;
      watchers = (map[String(data.category)] ?? []).filter((u) => u !== assignee);
      if (watchers.length) await tx.insert(s.workItemWatcher).values(watchers.map((userId) => ({ workItemId: item.id, userId }))).onConflictDoNothing();
    }
    await audit(tx, actor, "work_item", item.id, "created", { type: type.key, assignee });
    await emit(tx, "item.created", { workItemId: item.id, contactId: v.contactId, typeKey: type.key });
    await notify(
      tx,
      [assignee, ...watchers],
      { kind: `${type.key}_created`, title: `${type.nameAr} جديد #${item.ref}`, body: c.name ?? `+${c.phone}`, link: `/work/item/${item.id}` },
      actorId(actor),
    );
    return item;
  });
}

async function loadItem(tx: Tx, id: string) {
  const [row] = await tx.select().from(s.workItem).innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId)).where(eq(s.workItem.id, id));
  if (!row) throw new RuleError("not found");
  return { item: row.work_item, type: row.work_item_type as WorkType };
}

export async function getWorkItem(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const [row] = await tx
      .select()
      .from(s.workItem)
      .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
      .innerJoin(s.contact, eq(s.contact.id, s.workItem.contactId))
      .where(eq(s.workItem.id, id));
    if (!row) return null;
    const watchers = await tx.select({ userId: s.workItemWatcher.userId }).from(s.workItemWatcher).where(eq(s.workItemWatcher.workItemId, id));
    const history = await tx.select().from(s.auditLog).where(and(eq(s.auditLog.entity, "work_item"), eq(s.auditLog.entityId, id))).orderBy(desc(s.auditLog.at)).limit(50).catch(() => []);
    const [form] = row.work_item.source?.startsWith("form") ? await tx.select({ name: s.form.name }).from(s.formSubmission).innerJoin(s.form, eq(s.form.id, s.formSubmission.formId)).where(eq(s.formSubmission.workItemId, id)).limit(1) : [];
    return { item: row.work_item, type: row.work_item_type as WorkType, contact: row.contact, formName: form?.name ?? null, watchers: watchers.map((w) => w.userId), history };
  });
}

export async function moveStage(actor: Actor, id: string, stage: string) {
  return withActor(actor, async (tx) => {
    const { item, type } = await loadItem(tx, id);
    if (!type.stages.some((st) => st.key === stage)) throw new RuleError("invalid stage");
    if (item.stage === stage) return;
    await tx.update(s.workItem).set({ stage, archivedAt: null, lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(s.workItem.id, id));
    await audit(tx, actor, "work_item", id, "stage_changed", { from: item.stage, to: stage });
    await emit(tx, "item.stage_changed", { workItemId: id, contactId: item.contactId, from: item.stage, to: stage });
    const watchers = (await tx.select().from(s.workItemWatcher).where(eq(s.workItemWatcher.workItemId, id))).map((w) => w.userId);
    const st = type.stages.find((x) => x.key === stage)!;
    await notify(tx, [item.assigneeUserId, ...watchers], { kind: "stage_changed", title: `#${item.ref} ← ${st.nameAr}`, link: `/work/item/${id}` }, actorId(actor));
  });
}

/** The close rules of a workflow: which reason a status needs. Returns the cleaned reason. */
export function checkCloseReason(type: WorkType, status: "open" | "won" | "lost" | "abandoned", reason?: string | null) {
  if (!type.rules.statuses.includes(status)) throw new RuleError("status not allowed for this type");
  const r = reason?.trim() || null;
  if (status === "lost" && type.rules.lostNeedsReason && !r) throw new RuleError("a lost reason is required");
  // A listed reason, or "Other — <written reason>".
  const isOther = /^(أخرى|Other) — \S/.test(r ?? "");
  if (status === "lost" && r && type.rules.lostReasons?.length && type.rules.lostNeedsReason && !isOther && !type.rules.lostReasons.some((x) => r.startsWith(x))) throw new RuleError("pick a lost reason");
  if (status === "abandoned" && (!r || (!isOther && !(type.rules.abandonedReasons ?? []).some((x) => r.startsWith(x))))) throw new RuleError("pick an abandoned reason");
  return r;
}

export async function setStatus(actor: Actor, id: string, status: "open" | "won" | "lost" | "abandoned", reason?: string) {
  return withActor(actor, async (tx) => {
    const { item, type } = await loadItem(tx, id);
    if (!type.rules.statuses.includes(status)) throw new RuleError("status not allowed for this type");
    const r = checkCloseReason(type, status, reason);
    await tx
      .update(s.workItem)
      .set({ status, statusReason: status === "open" ? null : r, closedAt: status === "open" ? null : new Date(), lastActivityAt: new Date(), updatedAt: new Date() })
      .where(eq(s.workItem.id, id));
    await audit(tx, actor, "work_item", id, "status_changed", { from: item.status, to: status, reason: r });
    await emit(tx, "item.status_changed", { workItemId: id, contactId: item.contactId, from: item.status, to: status, reason: r });
  });
}

export async function updateWorkItemData(actor: Actor, id: string, data: Record<string, unknown>, title?: string | null) {
  return withActor(actor, async (tx) => {
    const { item, type } = await loadItem(tx, id);
    const merged = { ...(item.data as object), ...cleanData(type.fields, data) };
    await tx.update(s.workItem).set({ data: merged, title: title === undefined ? item.title : title, lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(s.workItem.id, id));
    await audit(tx, actor, "work_item", id, "updated", { fields: Object.keys(data) });
  });
}

/** `granted`: the caller already checked the employee's "reassign" permission. */
export async function reassignWorkItem(actor: Actor, id: string, userId: string | null, opts: { granted?: boolean } = {}) {
  if (!privileged(actor) && !opts.granted) throw new RuleError("only managers reassign");
  return withActor(actor, async (tx) => {
    const { item } = await loadItem(tx, id);
    if (item.assigneeUserId === userId) return;
    if (userId) {
      const [u] = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.id, userId), eq(s.user.active, true)));
      if (!u) throw new RuleError("employee not found or inactive");
    }
    await tx.update(s.workItem).set({ assigneeUserId: userId, lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(s.workItem.id, id));
    await audit(tx, actor, "work_item", id, "reassigned", { from: item.assigneeUserId, to: userId });
    await emit(tx, "item.assigned", { workItemId: id, contactId: item.contactId, from: item.assigneeUserId, to: userId });
    await notify(tx, [userId], { kind: "work_item_assigned", title: `بطاقة مسندة لك #${item.ref}`, link: `/work/item/${id}` }, actorId(actor));
  });
}

/** Active (non-archived) items of one type, for the board. */
export async function board(actor: Actor, typeKey: string, opts: { mine?: boolean; status?: "open" | "all" } = {}) {
  return withActor(actor, async (tx) => {
    const type = await typeByKey(tx, typeKey);
    const conds = [eq(s.workItem.typeId, type.id), isNull(s.workItem.archivedAt)];
    if (opts.status !== "all") conds.push(eq(s.workItem.status, "open"));
    if (opts.mine && actor.kind === "user") conds.push(eq(s.workItem.assigneeUserId, actor.userId));
    const items = await tx
      .select({
        id: s.workItem.id,
        ref: s.workItem.ref,
        stage: s.workItem.stage,
        status: s.workItem.status,
        title: s.workItem.title,
        data: s.workItem.data,
        assigneeUserId: s.workItem.assigneeUserId,
        lastActivityAt: s.workItem.lastActivityAt,
        contactId: s.contact.id,
        contactName: s.contact.name,
        contactPhone: s.contact.phone,
      })
      .from(s.workItem)
      .innerJoin(s.contact, eq(s.contact.id, s.workItem.contactId))
      .where(and(...conds))
      .orderBy(desc(s.workItem.lastActivityAt))
      .limit(1000);
    return { type, items };
  });
}

/** Archive items with no activity for `days` (spec §11.1). Returns how many. */
export async function archiveInactive(actor: Actor, days = 90) {
  return withActor(actor, async (tx) => {
    const res = await tx
      .update(s.workItem)
      .set({ archivedAt: new Date() })
      .where(and(isNull(s.workItem.archivedAt), sql`${s.workItem.lastActivityAt} < now() - make_interval(days => ${days})`))
      .returning({ id: s.workItem.id });
    return res.length;
  });
}

export async function restoreArchived(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    await tx.update(s.workItem).set({ archivedAt: null, lastActivityAt: new Date() }).where(eq(s.workItem.id, id));
    await audit(tx, actor, "work_item", id, "restored");
  });
}

export async function userNames(actor: Actor, ids?: string[]) {
  return withActor(actor, async (tx) => {
    const rows = await tx
      .select({ id: s.user.id, name: s.user.name, role: s.user.role, active: s.user.active })
      .from(s.user)
      .where(ids?.length ? inArray(s.user.id, ids) : undefined)
      .orderBy(s.user.name);
    return rows;
  });
}

/** The number is a customer's already: possibly one this employee may not see. */
export class CustomerExistsError extends RuleError {
  constructor() {
    super("a customer with this number already exists");
  }
}

export async function createContact(actor: Actor, v: { phone: string; name?: string; ownerUserId?: string | null }) {
  const phone = v.phone.replace(/\D/g, "").replace(/^00/, "");
  if (phone.length < 8 || phone.length > 15) throw new RuleError("invalid phone");
  return withActor(actor, async (tx) => {
    const owner = privileged(actor) ? (v.ownerUserId ?? null) : actorId(actor);
    if (await contactByPhone(tx, phone)) throw new CustomerExistsError();
    // Read back in a second step: an employee may see the row only once it exists, so an insert that
    // returns it is refused by the visibility rule (contact_select looks the customer up).
    const id = randomUUID();
    await tx.insert(s.contact).values({ id, phone, name: v.name?.trim() || null, ownerUserId: owner, source: "manual" }).onConflictDoNothing();
    const [c] = await tx.select().from(s.contact).where(eq(s.contact.id, id));
    if (!c) throw new CustomerExistsError();
    await audit(tx, actor, "contact", c.id, "created", { owner });
    return c;
  });
}

export async function listNotifications(actor: Actor, limit = 50) {
  return withActor(actor, (tx) => tx.select().from(s.notification).orderBy(desc(s.notification.createdAt)).limit(limit));
}

export async function unreadCount(actor: Actor) {
  return withActor(actor, async (tx) => {
    const [r] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.notification).where(isNull(s.notification.readAt));
    return r?.n ?? 0;
  });
}

export async function markAllRead(actor: Actor) {
  return withActor(actor, (tx) => tx.update(s.notification).set({ readAt: new Date() }).where(isNull(s.notification.readAt)));
}
