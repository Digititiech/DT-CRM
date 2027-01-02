import { startChatTx } from "@/lib/inbox/start";
import { syncState } from "@/lib/inbox/sync";
import { QR_TYPES } from "@/lib/channels";
import { chatAccess, seesAllCustomers } from "@/lib/privacy/access";
import type { CompanyFeatures } from "@/lib/permissions/features";
import { getCompanySettings } from "@/lib/settings/company";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import * as s from "@/db/schema";
import { emit } from "@/lib/automation/emit";
import { legsOf, markThreads } from "@/lib/inbox/reads";
import { fieldOut } from "./api-forms";
import { ApiError, contactOut, findContact, getCard } from "./api";

/** The rest of API v1 (see reference.ts for the list). Each runs inside the key's company (system actor). */

const str = (v: unknown, max = 500) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const page = (u: URL) => ({ limit: Math.min(100, Math.max(1, Number(u.searchParams.get("limit")) || 25)), offset: Math.max(0, Number(u.searchParams.get("offset")) || 0) });
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);
const sys = (companyId: string) => ({ kind: "system" as const, companyId });

async function contactById(tx: Tx, id: string) {
  if (!isUuid(id)) throw new ApiError(404, "not_found", "customer not found");
  const [c] = await tx.select().from(s.contact).where(and(eq(s.contact.id, id), eq(s.contact.isGroup, false)));
  if (!c) throw new ApiError(404, "not_found", "customer not found");
  return c;
}

/* ---------------------------------------------------------------- customers */

export async function contactDetail(tx: Tx, id: string) {
  const c = await contactById(tx, id);
  const tags = (await tx.select({ name: s.tag.name }).from(s.contactTag).innerJoin(s.tag, eq(s.tag.id, s.contactTag.tagId)).where(eq(s.contactTag.contactId, c.id))).map((t) => t.name);
  const followers = (await tx.select({ id: s.contactFollower.userId }).from(s.contactFollower).where(eq(s.contactFollower.contactId, c.id))).map((f) => f.id);
  return { ...contactOut(c), tags, follower_user_ids: followers, archived: !!c.archivedAt };
}

export async function patchContact(tx: Tx, id: string, b: Record<string, unknown>) {
  const c = await contactById(tx, id);
  const set: Partial<typeof s.contact.$inferInsert> = { updatedAt: new Date() };
  if (b.name !== undefined) set.name = str(b.name, 120) ?? null;
  if (b.email !== undefined) set.email = str(b.email, 200) ?? null;
  if (b.custom && typeof b.custom === "object" && !Array.isArray(b.custom)) set.custom = { ...(c.custom as object), ...(b.custom as object) };
  if (typeof b.do_not_disturb === "boolean") Object.assign(set, { dnd: b.do_not_disturb, dndAt: b.do_not_disturb ? new Date() : null });
  if (typeof b.archived === "boolean") set.archivedAt = b.archived ? (c.archivedAt ?? new Date()) : null;
  let ownerChanged = false;
  if (b.owner_user_id !== undefined) {
    const owner = b.owner_user_id === null ? null : str(b.owner_user_id, 60);
    if (owner) {
      const [u] = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.id, owner), eq(s.user.active, true)));
      if (!u) throw new ApiError(422, "invalid", "owner_user_id: no active employee with this id");
    }
    if ((owner ?? null) !== c.ownerUserId) {
      set.ownerUserId = owner ?? null;
      ownerChanged = true;
    }
  }
  await tx.update(s.contact).set(set).where(eq(s.contact.id, c.id));
  if (ownerChanged) {
    await tx.insert(s.auditLog).values({ entity: "contact", entityId: c.id, action: "owner_assigned", data: { from: c.ownerUserId, to: set.ownerUserId, reason: "api" } });
    await emit(tx, "contact.owner_assigned", { contactId: c.id, from: c.ownerUserId, to: set.ownerUserId });
  }
  return contactDetail(tx, c.id);
}

/** The same data-protection deletion the app does (customer, chats, cards, files). */
export async function deleteContact(tx: Tx, companyId: string, id: string) {
  const c = await contactById(tx, id);
  const { deleteContactData } = await import("@/lib/contacts/profile");
  await deleteContactData(sys(companyId), c.id);
  return { deleted: true, id: c.id };
}

async function tagIds(tx: Tx, names: unknown, create: boolean) {
  if (!Array.isArray(names) || !names.length) throw new ApiError(422, "invalid", "tags must be a non-empty list of names");
  const clean = [...new Set(names.filter((t): t is string => typeof t === "string" && !!t.trim()).map((t) => t.trim().slice(0, 40)))].slice(0, 50);
  if (create && clean.length) await tx.insert(s.tag).values(clean.map((name) => ({ name }))).onConflictDoNothing();
  return clean.length ? (await tx.select({ id: s.tag.id }).from(s.tag).where(inArray(s.tag.name, clean))).map((t) => t.id) : [];
}

export async function tagContact(tx: Tx, id: string, b: Record<string, unknown>, add: boolean) {
  const c = await contactById(tx, id);
  const ids = await tagIds(tx, b.tags, add);
  if (ids.length) {
    if (add) await tx.insert(s.contactTag).values(ids.map((tagId) => ({ contactId: c.id, tagId }))).onConflictDoNothing();
    else await tx.delete(s.contactTag).where(and(eq(s.contactTag.contactId, c.id), inArray(s.contactTag.tagId, ids)));
  }
  return contactDetail(tx, c.id);
}

export async function listTags(tx: Tx) {
  return { items: await tx.select({ id: s.tag.id, name: s.tag.name }).from(s.tag).orderBy(asc(s.tag.name)) };
}

export async function createTag(tx: Tx, b: Record<string, unknown>) {
  const name = str(b.name, 40);
  if (!name) throw new ApiError(422, "invalid", "name is required");
  await tx.insert(s.tag).values({ name }).onConflictDoNothing();
  const [t] = await tx.select({ id: s.tag.id, name: s.tag.name }).from(s.tag).where(eq(s.tag.name, name));
  return t;
}

export async function listFields(tx: Tx) {
  const { contactFieldDefs } = await import("@/lib/contacts/fields-admin");
  const defs = await contactFieldDefs(tx);
  return { items: defs.map(fieldOut) };
}

/* ---------------------------------------------------------------- workflows, notes, tasks */

export async function listWorkflows(tx: Tx) {
  const types = await tx.select().from(s.workItemType).orderBy(asc(s.workItemType.position));
  return {
    items: types.map((t) => ({ key: t.key, name_ar: t.nameAr, name_en: t.nameEn, stages: t.stages, fields: t.fields, rules: t.rules })),
  };
}

export async function cardNotes(tx: Tx, ref: string) {
  const { w } = await getCard(tx, ref);
  const rows = await tx.select().from(s.workItemNote).where(eq(s.workItemNote.workItemId, w.id)).orderBy(desc(s.workItemNote.createdAt)).limit(200);
  return { items: rows.map((n) => ({ id: n.id, body: n.body, user_id: n.userId, created_at: n.createdAt })) };
}

export async function addCardNote(tx: Tx, ref: string, b: Record<string, unknown>) {
  const { w } = await getCard(tx, ref);
  const text = str(b.body, 4000);
  if (!text) throw new ApiError(422, "invalid", "body is required");
  const [n] = await tx.insert(s.workItemNote).values({ workItemId: w.id, body: text }).returning();
  await tx.update(s.workItem).set({ lastActivityAt: new Date() }).where(eq(s.workItem.id, w.id));
  return { id: n.id, body: n.body, created_at: n.createdAt };
}

const taskOut = (t: typeof s.task.$inferSelect) => ({
  id: t.id,
  title: t.title,
  notes: t.notes,
  status: t.status,
  due_at: t.dueAt,
  assignee_user_id: t.assigneeUserId,
  contact_id: t.contactId,
  card_id: t.workItemId,
  done_at: t.doneAt,
  created_at: t.createdAt,
});

export async function listTasksApi(tx: Tx, u: URL) {
  const { limit, offset } = page(u);
  const st = u.searchParams.get("status");
  const who = u.searchParams.get("assignee_user_id");
  const contact = u.searchParams.get("contact_id");
  const rows = await tx
    .select()
    .from(s.task)
    .where(and(st === "open" || st === "done" ? sql`${s.task.status} = ${st}` : undefined, who ? eq(s.task.assigneeUserId, who) : undefined, contact && isUuid(contact) ? eq(s.task.contactId, contact) : undefined))
    .orderBy(asc(s.task.dueAt), desc(s.task.createdAt))
    .limit(limit)
    .offset(offset);
  return { items: rows.map(taskOut), limit, offset };
}

const date = (v: unknown) => {
  if (v === null) return null;
  const d = typeof v === "string" ? new Date(v) : null;
  if (!d || Number.isNaN(+d)) throw new ApiError(422, "invalid", "dates are ISO 8601, e.g. 2027-01-05T09:00:00+04:00");
  return d;
};

export async function createTaskApi(tx: Tx, companyId: string, b: Record<string, unknown>) {
  const { createTask } = await import("@/lib/tasks/service");
  let workItemId: string | null = null;
  if (b.card_ref !== undefined) workItemId = (await getCard(tx, String(b.card_ref))).w.id;
  try {
    const row = await createTask(sys(companyId), { title: str(b.title, 300) ?? "", notes: str(b.notes, 4000) ?? null, dueAt: b.due_at === undefined ? null : date(b.due_at), assigneeUserId: str(b.assignee_user_id, 60) ?? null, contactId: str(b.contact_id, 60) ?? null, workItemId, source: "automation" }, tx);
    return taskOut(row);
  } catch (e) {
    throw new ApiError(422, "invalid", e instanceof Error ? e.message : "invalid task");
  }
}

export async function patchTask(tx: Tx, id: string, b: Record<string, unknown>) {
  if (!isUuid(id)) throw new ApiError(404, "not_found", "task not found");
  const [t] = await tx.select().from(s.task).where(eq(s.task.id, id));
  if (!t) throw new ApiError(404, "not_found", "task not found");
  const set: Partial<typeof s.task.$inferInsert> = {};
  if (b.title !== undefined) {
    const v = str(b.title, 300);
    if (!v) throw new ApiError(422, "invalid", "title cannot be empty");
    set.title = v;
  }
  if (b.notes !== undefined) set.notes = str(b.notes, 4000) ?? null;
  if (b.due_at !== undefined) set.dueAt = date(b.due_at);
  if (typeof b.done === "boolean") Object.assign(set, b.done ? { status: "done", doneAt: new Date() } : { status: "open", doneAt: null });
  const [u] = Object.keys(set).length ? await tx.update(s.task).set(set).where(eq(s.task.id, id)).returning() : [t];
  return taskOut(u);
}

/* ---------------------------------------------------------------- conversations, templates, numbers */

/** One conversation per customer, whatever the numbers and mailboxes. The id of any of its channels opens it. */
export async function listConversationsApi(tx: Tx, u: URL) {
  const { limit, offset } = page(u);
  const contact = u.searchParams.get("contact_id"), number = u.searchParams.get("number_id"), unread = u.searchParams.get("unread") === "true";
  const f = [contact && isUuid(contact) ? sql`cv.contact_id = ${contact}` : null, number && isUuid(number) ? sql`EXISTS (SELECT 1 FROM conversation o WHERE o.contact_id = cv.contact_id AND o.number_id = ${number})` : null].filter((x) => !!x);
  const rows = (
    await tx.execute<{ contact_id: string; name: string | null; phone: string; is_group: boolean; owner_user_id: string | null; last: Date | null; unread: number; channels: { id: string; number_id: string; number: string; type: string; unread: number }[] }>(sql`
      SELECT c.id AS contact_id, c.name, c.phone, c.is_group, c.owner_user_id, max(cv.last_message_at) AS last, sum(cv.unread_count)::int AS unread,
        json_agg(json_build_object('id', cv.id, 'number_id', n.id, 'number', n.label, 'type', n.type, 'unread', cv.unread_count) ORDER BY cv.last_message_at DESC NULLS LAST) AS channels
      FROM conversation cv JOIN contact c ON c.id = cv.contact_id JOIN whatsapp_number n ON n.id = cv.number_id
      ${f.length ? sql`WHERE ${sql.join(f, sql` AND `)}` : sql``}
      GROUP BY c.id ${unread ? sql`HAVING sum(cv.unread_count) > 0` : sql``}
      ORDER BY last DESC NULLS LAST, c.id LIMIT ${limit} OFFSET ${offset}`)
  ).rows;
  return {
    items: rows.map((r) => ({
      id: r.channels[0].id, contact_id: r.contact_id, contact_name: r.name, phone: r.is_group ? null : r.phone, is_group: r.is_group, owner_user_id: r.owner_user_id,
      number_id: r.channels[0].number_id, number: r.channels[0].number, unread: r.unread, last_message_at: r.last,
      channels: r.channels.map((x) => ({ id: x.id, number_id: x.number_id, number: x.number, kind: x.type === "email" ? "email" : "whatsapp", unread: x.unread })),
    })),
    limit,
    offset,
  };
}

/** POST /conversations: the customer's chat on one of the company's WhatsApp numbers, empty if new. Nothing is sent. */
export async function startConversationApi(tx: Tx, b: Record<string, unknown>) {
  const c = await findContact(tx, b);
  if (!isUuid(String(b.number_id ?? ""))) throw new ApiError(422, "invalid", "number_id is required");
  try {
    const r = await startChatTx(tx, { kind: "system", companyId: c.companyId! }, c.id, String(b.number_id));
    return { id: r.id, created: r.created, contact_id: c.id, number_id: String(b.number_id) };
  } catch (e) {
    const why: Record<string, [number, string, string]> = {
      "you are not assigned to this number": [404, "not_found", "no such WhatsApp number to send from"],
      number_down: [422, "number_disconnected", "this number is not connected"],
      customer_dnd: [422, "do_not_disturb", "the customer asked not to be contacted"],
      no_phone: [422, "invalid", "this customer cannot be reached on that number"],
    };
    const w = why[e instanceof Error ? e.message : ""];
    if (w) throw new ApiError(...w);
    throw e;
  }
}

export async function conversationMessages(tx: Tx, id: string, u: URL) {
  const t = isUuid(id) ? await legsOf(tx, id) : null;
  if (!t) throw new ApiError(404, "not_found", "conversation not found");
  const { limit, offset } = page(u);
  const rows = await tx
    .select({ m: s.message, numberId: s.whatsappNumber.id, number: s.whatsappNumber.label })
    .from(s.message)
    .innerJoin(s.conversation, eq(s.conversation.id, s.message.conversationId))
    .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
    .where(and(inArray(s.message.conversationId, t.ids), sql`${s.message.kind} <> 'note'`))
    .orderBy(desc(s.message.createdAt))
    .limit(limit)
    .offset(offset);
  return {
    items: rows.map(({ m, numberId, number }) => ({
      id: m.id, direction: m.direction, kind: m.kind, body: m.body, status: m.status, has_media: !!m.mediaPath, voice: m.voice, duration_seconds: m.durationSec, sent_by_user_id: m.sentByUserId, origin: m.origin, sender_name: m.senderName,
      number_id: numberId, number, created_at: m.createdAt, delivered_at: m.deliveredAt, read_at: m.readAt, read_by_user_id: m.readByUserId, read_via: m.readVia,
    })),
    limit,
    offset,
  };
}

export async function markConversationRead(tx: Tx, id: string, read: boolean) {
  if (!isUuid(id) || !(await legsOf(tx, id))) throw new ApiError(404, "not_found", "conversation not found");
  await markThreads(tx, [id], read, null);
  return { id, read };
}

/** Is this one of the company's live WhatsApp numbers? */
export async function sendableId(tx: Tx, id: string) {
  if (!isUuid(id)) return false;
  const [n] = await tx.select({ id: s.whatsappNumber.id }).from(s.whatsappNumber).where(and(eq(s.whatsappNumber.id, id), sql`${s.whatsappNumber.status} <> 'archive' AND ${s.whatsappNumber.type} <> 'email'`));
  return !!n;
}

export async function listTemplatesApi(tx: Tx) {
  const rows = await tx.select().from(s.messageTemplate).orderBy(asc(s.messageTemplate.name));
  return { items: rows.map((t) => ({ id: t.id, name: t.name, body_ar: t.bodyAr, body_en: t.bodyEn, has_attachment: !!t.attachmentPath })) };
}

/** The template's text for one customer, variables filled in. */
export async function templateText(tx: Tx, templateId: string, contactId: string) {
  if (!isUuid(templateId)) throw new ApiError(404, "not_found", "template not found");
  const [t] = await tx.select().from(s.messageTemplate).where(eq(s.messageTemplate.id, templateId));
  if (!t) throw new ApiError(404, "not_found", "template not found");
  const [c] = await tx.select().from(s.contact).where(eq(s.contact.id, contactId));
  const [co] = await tx.select({ name: s.company.name, slug: s.company.slug }).from(s.company).where(eq(s.company.id, sql`app.cid()`));
  const { render } = await import("@/lib/templates/render");
  const { contactFieldDefs } = await import("@/lib/contacts/fields-admin");
  return render(t.bodyAr || t.bodyEn || "", { contact: { id: c.id, name: c.name, phone: c.phone, custom: c.custom as Record<string, unknown> }, fields: await contactFieldDefs(tx), company: co, baseUrl: process.env.BETTER_AUTH_URL, dateFormat: (await getCompanySettings(tx)).region.dateFormat }).trim();
}

export async function listNumbersApi(tx: Tx) {
  const rows = await tx.select().from(s.whatsappNumber).where(sql`${s.whatsappNumber.status} <> 'archive'`).orderBy(asc(s.whatsappNumber.label));
  return { items: rows.map((n) => ({ id: n.id, label: n.label, phone: n.phone, type: n.type, status: n.status, sync: (QR_TYPES as readonly string[]).includes(n.type) ? syncState(n) : null, last_sync_at: n.lastSyncAt, link_refused: n.linkRefused, owner_user_id: n.ownerUserId })) };
}

export async function listCampaignsApi(tx: Tx) {
  const rows = await tx.select().from(s.campaign).orderBy(desc(s.campaign.createdAt)).limit(100);
  return { items: rows.map((c) => ({ id: c.id, name: c.name, status: c.status, number_id: c.numberId, total: c.total, sent: c.sent, skipped: c.skipped, start_at: c.startAt, end_at: c.endAt, created_at: c.createdAt })) };
}

/* ---------------------------------------------------------------- company */

export async function listUsersApi(tx: Tx, features: CompanyFeatures) {
  const rows = await tx.select({ id: s.user.id, name: s.user.name, email: s.user.email, role: s.user.role, active: s.user.active, permissions: s.user.permissions }).from(s.user).where(isNull(s.user.platformRole)).orderBy(asc(s.user.name));
  return { items: rows.map(({ permissions, ...u }) => ({ ...u, role: u.role === "agent" ? "employee" : "manager", reads_chats: chatAccess({ role: u.role, permissions }, features), sees_all_customers: seesAllCustomers({ role: u.role, permissions }, features) })) };
}

export async function reportOverview(companyId: string, u: URL) {
  const { overviewReport, rangeFrom } = await import("@/lib/reports/analytics");
  const ok = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  const r = rangeFrom({ from: ok(u.searchParams.get("from")), to: ok(u.searchParams.get("to")), range: ok(u.searchParams.get("from")) ? "custom" : (u.searchParams.get("range") ?? "30d") });
  const out = await overviewReport(sys(companyId), { from: r.from, to: r.to });
  return { from: r.from, to: r.to, figures: out.now, previous_period: out.before };
}

/* ---------------------------------------------------------------- finance */

const finErr = (e: unknown) => new ApiError(422, "invalid", e instanceof Error ? e.message : "invalid");

export async function financeDocs(companyId: string, u: URL) {
  const fin = await import("@/lib/finance/service");
  const kind = u.searchParams.get("kind");
  if (kind !== "quote" && kind !== "invoice" && kind !== "credit_note") throw new ApiError(422, "invalid", "kind is quote, invoice or credit_note");
  const contact = u.searchParams.get("contact_id");
  const rows = await fin.listDocs(sys(companyId), { kind, status: u.searchParams.get("status") ?? undefined, contactId: contact && isUuid(contact) ? contact : undefined });
  return { items: rows.map(docOut) };
}

const docOut = (d: typeof s.finDoc.$inferSelect) => ({
  id: d.id,
  kind: d.kind,
  number: d.number,
  status: d.status,
  contact_id: d.contactId,
  card_id: d.workItemId,
  buyer: d.buyer,
  currency: d.currency,
  tax_invoice: d.taxInvoice,
  subtotal: d.subtotal,
  discount: d.discountTotal,
  document_discount: { kind: d.discountKind === "amount" ? "amount" : "percent", value: d.discountValue, amount: d.docDiscount },
  tax: d.taxTotal,
  total: d.total,
  paid: d.paidTotal,
  issue_date: d.issueDate,
  due_date: d.dueDate,
  valid_until: d.validUntil,
  customer_link: `${(process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "")}/d/${d.publicToken}`,
  created_at: d.createdAt,
});

export async function financeDoc(companyId: string, id: string) {
  const fin = await import("@/lib/finance/service");
  if (!isUuid(id)) throw new ApiError(404, "not_found", "document not found");
  const r = await fin.getDoc(sys(companyId), id).catch(() => null);
  if (!r) throw new ApiError(404, "not_found", "document not found");
  return {
    ...docOut(r.doc),
    lines: r.lines.map((l) => ({ description: l.description, qty: l.qty, unit_price: l.unitPrice, discount_pct: l.discountPct, discount_amount: l.discountAmount, tax_rate: l.taxRate, net: l.net, tax: l.tax })),
    payments: r.payments.map(({ p }) => ({ id: p.id, amount: p.amount, date: p.date, method: p.method, reference: p.reference, voided: !!p.voidedAt })),
  };
}

export async function createFinanceDoc(tx: Tx, companyId: string, b: Record<string, unknown>) {
  const fin = await import("@/lib/finance/service");
  const kind = b.kind === "invoice" ? "invoice" : b.kind === "quote" ? "quote" : null;
  if (!kind) throw new ApiError(422, "invalid", "kind is quote or invoice");
  const c = await findContact(tx, b);
  const lines = Array.isArray(b.lines) ? (b.lines as Record<string, unknown>[]) : [];
  if (!lines.length || lines.length > 200) throw new ApiError(422, "invalid", "lines: 1 to 200 lines");
  const cardId = b.card_ref !== undefined ? (await getCard(tx, String(b.card_ref))).w.id : null;
  try {
    const id = await fin.saveDraft(sys(companyId), {
      kind,
      contactId: c.id,
      workItemId: cardId,
      lines: lines.map((l) => ({ description: String(l.description ?? ""), qty: String(l.qty ?? "1"), unitPrice: String(l.unit_price ?? "0"), discountPct: String(l.discount_pct ?? "0"), discountAmount: String(l.discount_amount ?? "0"), taxRate: String(l.tax_rate ?? "5") })),
      discount: b.discount_amount !== undefined ? { kind: "amount", value: String(b.discount_amount) } : b.discount_pct !== undefined ? { kind: "pct", value: String(b.discount_pct) } : null,
      discountReason: str(b.discount_reason, 500) ?? null,
      notes: str(b.notes, 2000) ?? null,
      terms: str(b.terms, 4000) ?? null,
      buyerTrn: str(b.buyer_trn, 30) ?? null,
    });
    if (b.issue === true) await fin.issueDoc(sys(companyId), id);
    return financeDoc(companyId, id);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw finErr(e);
  }
}

export async function issueFinanceDoc(companyId: string, id: string) {
  const fin = await import("@/lib/finance/service");
  try {
    await fin.issueDoc(sys(companyId), id);
  } catch (e) {
    throw finErr(e);
  }
  return financeDoc(companyId, id);
}

export async function payFinanceDoc(companyId: string, id: string, b: Record<string, unknown>) {
  const fin = await import("@/lib/finance/service");
  try {
    await fin.addPayment(sys(companyId), { docId: id, amount: String(b.amount ?? ""), method: String(b.method ?? ""), date: str(b.date, 10), reference: str(b.reference, 120) });
  } catch (e) {
    throw finErr(e);
  }
  return financeDoc(companyId, id);
}

export async function financeStatement(companyId: string, u: URL) {
  const { customerStatement } = await import("@/lib/finance/sending");
  const [contact, from, to] = ["contact_id", "from", "to"].map((k) => u.searchParams.get(k) ?? "");
  if (!isUuid(contact)) throw new ApiError(422, "invalid", "contact_id is required");
  if (![from, to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) throw new ApiError(422, "invalid", "from and to are YYYY-MM-DD");
  const r = await customerStatement(sys(companyId), contact, { from, to, currency: u.searchParams.get("currency") ?? undefined });
  if (!r) throw new ApiError(404, "not_found", "customer not found");
  return { contact_id: contact, currency: r.currency, currencies: r.currencies, from, to, opening: r.plain(r.opening), charged: r.plain(r.debit), credited: r.plain(r.credit), closing: r.plain(r.closing), entries: r.rows.map((x) => ({ date: x.date, kind: x.kind, number: x.number, invoice_number: x.ref, charged: r.plain(x.debit), credited: r.plain(x.credit), balance: r.plain(x.balance) })) };
}

export async function financeExpenses(companyId: string, u: URL) {
  const fin = await import("@/lib/finance/service");
  const ok = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  const rows = await fin.listExpenses(sys(companyId), { from: ok(u.searchParams.get("from")), to: ok(u.searchParams.get("to")) });
  return { items: rows.map(({ e, account }) => ({ id: e.id, date: e.date, category: account, net: e.net, tax: e.tax, total: e.total, currency: e.currency, supplier: e.supplierName, reference: e.reference, voided: !!e.voidedAt })) };
}

export async function createExpense(companyId: string, b: Record<string, unknown>) {
  const fin = await import("@/lib/finance/service");
  const accounts = await fin.listAccounts(sys(companyId));
  const cat = accounts.find((a) => a.code === str(b.account_code, 10) && a.type === "expense");
  if (!cat) throw new ApiError(422, "invalid", `account_code: one of ${accounts.filter((a) => a.type === "expense").map((a) => a.code).join(", ")}`);
  const from = accounts.find((a) => a.kind === (b.paid_from === "cash" ? "cash" : "bank") && a.active);
  try {
    const id = await fin.addExpense(sys(companyId), { accountId: cat.id, paidFromAccountId: from!.id, net: String(b.net ?? ""), tax: str(b.tax, 20), supplierName: str(b.supplier, 120), date: str(b.date, 10), reference: str(b.reference, 120) });
    return { id };
  } catch (e) {
    throw finErr(e);
  }
}

export async function financeItems(companyId: string) {
  const fin = await import("@/lib/finance/service");
  return { items: (await fin.listItems(sys(companyId))).map((i) => ({ id: i.id, name: i.name, description: i.description, unit: i.unit, price: i.price, tax_rate: i.taxRate })) };
}

export async function createFinanceItem(companyId: string, b: Record<string, unknown>) {
  const fin = await import("@/lib/finance/service");
  try {
    const i = await fin.saveItem(sys(companyId), { name: str(b.name, 200) ?? "", description: str(b.description, 500), unit: str(b.unit, 40), price: String(b.price ?? "0"), taxRate: String(b.tax_rate ?? "5") });
    return { id: i.id, name: i.name, price: i.price, tax_rate: i.taxRate };
  } catch (e) {
    throw finErr(e);
  }
}



/** One search over everything the key may read; groups it has no scope for are left out. */
export async function searchApi(tx: Tx, companyId: string, scopes: readonly string[], u: URL) {
  const { GROUP_FEATURE, SEARCH_GROUPS, searchAll } = await import("@/lib/search");
  const { featuresOf } = await import("@/lib/platform/rollout");
  const { companyHas } = await import("@/lib/permissions/features");
  const q = (u.searchParams.get("q") ?? "").trim();
  if (q.length < 2) throw new ApiError(422, "invalid", "q needs at least 2 characters");
  const need = { contacts: "contacts:read", chats: "conversations:read", cards: "cards:read", tasks: "tasks:read", quotes: "finance:read", invoices: "finance:read" } as const;
  const has = await featuresOf(tx, companyId);
  const groups = SEARCH_GROUPS.filter((g) => scopes.includes(need[g]) && companyHas(has, GROUP_FEATURE[g]));
  const r = await searchAll(sys(companyId), q, groups);
  return Object.fromEntries(groups.map((g) => [g, r[g].map((x) => ({ id: x.id, title: x.title, detail: x.sub, phone: x.phone, status: x.status, amount: x.amount, currency: x.currency, at: x.at }))]));
}
