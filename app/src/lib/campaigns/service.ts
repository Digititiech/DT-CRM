import { companyDial } from "@/lib/settings/company";
import { and, asc, desc, eq, exists, gte, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { contactQueryFrom, contactWhere } from "@/lib/contacts/list";
import { normalizePhone } from "@/lib/phone/countries";
import { withActor, withSystem, type Actor, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import type { CampaignAudience, CampaignSchedule } from "@/db/schema";
import { DAYS, getCompanySettings, isOpenAt, nextOpenAt, type CompanySettings } from "@/lib/settings/company";
import { render } from "@/lib/templates/render";
import { contactFieldDefs } from "@/lib/contacts/fields-admin";

/**
 * Promotion campaigns (spec §6.6, approved improvement (a)): only from a
 * promotion number, in small batches with random waits, inside working hours,
 * under a daily cap, never to customers who opted out.
 */
export class CampaignError extends Error {}

const privileged = (a: Actor) => a.kind === "system" || a.role === "admin" || a.role === "manager";
const CID = sql.raw('"contact"."id"');

/**
 * The customers a campaign reaches (opted-out and archived customers never count).
 * Nothing chosen means nobody, never everyone: customers are picked on the customers page (owner, 2027-01-01).
 */
function audienceWhere(a: CampaignAudience, actor: Actor, optedOut = false): SQL | undefined {
  const base = [eq(s.contact.dnd, optedOut), isNull(s.contact.archivedAt), eq(s.contact.isGroup, false)];
  const c: (SQL | undefined)[] = [];
  if (a.contactIds) c.push(a.contactIds.length ? inArray(s.contact.id, a.contactIds.slice(0, 5000)) : sql`false`);
  // An empty filter is "all N results" of the customers page, picked there on purpose.
  if (typeof a.contactQuery === "string") c.push(contactWhere(actor, contactQueryFrom(a.contactQuery)) ?? sql`true`);
  if (a.tags?.length) c.push(exists(sql`(SELECT 1 FROM contact_tag ct JOIN tag t ON t.id = ct.tag_id WHERE ct.contact_id = ${CID} AND t.name IN (${sql.join(a.tags.map((x) => sql`${x}`), sql`, `)}))`));
  if (a.ownerUserId === "none") c.push(isNull(s.contact.ownerUserId));
  else if (a.ownerUserId) c.push(eq(s.contact.ownerUserId, a.ownerUserId));
  if (a.activeDays) c.push(sql`${s.contact.lastActivityAt} >= now() - make_interval(days => ${a.activeDays})`);
  if (a.numberIds?.length) c.push(exists(sql`(SELECT 1 FROM conversation cv WHERE cv.contact_id = ${CID} AND cv.number_id IN (${sql.join(a.numberIds.map((x) => sql`${x}`), sql`, `)}))`));
  const filters = c.length ? and(...c) : undefined;
  const extra: SQL[] = [];
  if (a.extraIds?.length) extra.push(inArray(s.contact.id, a.extraIds.slice(0, 5000)));
  for (const q of a.extraQueries ?? []) extra.push(contactWhere(actor, contactQueryFrom(q)) ?? sql`true`);
  if (!extra.length) return and(...base, filters ?? sql`false`);
  // Customers added from the customers page count even when they don't match the filters.
  return and(...base, or(filters ?? sql`false`, ...extra));
}

export async function previewAudience(actor: Actor, a: CampaignAudience) {
  if (!privileged(actor)) throw new CampaignError("not allowed");
  return withActor(actor, async (tx) => (await tx.select({ n: sql<number>`count(*)::int` }).from(s.contact).where(audienceWhere(a, actor)))[0].n);
}

/** A campaign's schedule with every gap filled from the company's campaign settings. */
export function resolveSchedule(sc: CampaignSchedule | null | undefined, st: Pick<CompanySettings, "campaigns" | "region">) {
  const d = st.campaigns;
  const v = sc ?? { mode: "drip" as const };
  const clamp = (n: number | undefined, lo: number, hi: number, dflt: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n!))) : dflt);
  const waitMin = clamp(v.waitMin, 1, 1440, d.intervalMin);
  const gapMin = clamp(v.gapMin, 10, 600, 20);
  const r = {
    mode: v.mode,
    batchSize: clamp(v.batchSize, 1, 200, d.batchSize),
    waitMin,
    waitMax: Math.max(waitMin, clamp(v.waitMax, 1, 1440, d.intervalMax)),
    gapMin,
    gapMax: Math.max(gapMin, clamp(v.gapMax, 10, 600, 60)),
    dailyCap: clamp(v.dailyCap, 1, 5000, d.dailyCap),
    endAt: v.endAt ? new Date(v.endAt) : null,
    hours: st.region.workingHours,
  };
  if (v.companyHours === false && v.days?.length) {
    const from = /^\d\d:\d\d$/.test(v.from ?? "") ? v.from! : "08:00";
    const to = /^\d\d:\d\d$/.test(v.to ?? "") ? v.to! : "20:00";
    r.hours = Object.fromEntries(DAYS.map((day) => [day, { open: v.days!.includes(day), from, to }])) as typeof r.hours;
  }
  return r;
}

export type CampaignMessage = { bodyAr?: string | null; bodyEn?: string | null; attachment?: { path: string; mime: string; name: string } | null };

/** The media kind WhatsApp sends a file as. */
export function mediaKindOf(mime: string) {
  return mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : "document";
}

/**
 * The line every campaign message ends with, telling the customer how to stop them (order of 2027-01-02, item 2).
 * The word in it is one the program really listens for. Null only when the company removed every opt-out word.
 */
export function optOutLines(c: CompanySettings["campaigns"]): { ar: string; en: string } | null {
  const words = c.optOutKeywords.map((w) => w.trim()).filter(Boolean);
  if (!words.length) return null;
  const arabic = words.find((w) => /[\u0600-\u06FF]/.test(w)) ?? words[0];
  const latin = words.find((w) => /^[\x20-\x7e]+$/.test(w)) ?? words[0];
  const put = (line: string, usual: string, word: string) => (line.includes("{{word}}") ? line : line ? `${line} {{word}}` : usual).replaceAll("{{word}}", word);
  return { ar: put(c.optOutLineAr, "لإيقاف هذه الرسائل أرسل: {{word}}", arabic), en: put(c.optOutLineEn, "To stop these messages, reply: {{word}}", latin) };
}
/** The message with its opt-out line under it. */
export const withOptOut = (body: string, line: string | null | undefined) => (line ? (body ? `${body}\n\n${line}` : line) : body);

/** What fills a campaign's variables for one customer. */
async function renderContext(tx: Tx, baseUrl?: string) {
  const st = await getCompanySettings(tx);
  const [company] = await tx.select({ name: s.company.name, slug: s.company.slug }).from(s.company).where(sql`${s.company.id} = app.cid()`);
  const fields = await contactFieldDefs(tx);
  return (contact: { id: string; name: string | null; phone: string; custom: unknown }) => ({
    contact: { id: contact.id, name: contact.name, phone: contact.phone, custom: contact.custom as Record<string, unknown> },
    fields,
    company: { ...company, legalName: st.company.legalNameAr, phone: st.company.phone, email: st.company.email, website: st.company.website, reviewLink: st.rating.reviewLink },
    baseUrl: baseUrl ?? process.env.BETTER_AUTH_URL,
    dateFormat: st.region.dateFormat,
  });
}

/**
 * Live preview for the campaign builder: how many customers match, and the
 * message filled in for the first of them (or a sample customer when none match).
 */
export async function previewCampaign(actor: Actor, v: { audience: CampaignAudience; bodyAr: string; bodyEn: string }) {
  if (!privileged(actor)) throw new CampaignError("not allowed");
  return withActor(actor, async (tx) => {
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.contact).where(audienceWhere(v.audience, actor));
    const [first] = await tx
      .select({ id: s.contact.id, name: s.contact.name, phone: s.contact.phone, custom: s.contact.custom })
      .from(s.contact)
      .where(audienceWhere(v.audience, actor))
      .orderBy(sql`${s.contact.lastActivityAt} DESC NULLS LAST`)
      .limit(1);
    const who = first ?? { id: "00000000-0000-0000-0000-000000000000", name: "محمد أحمد", phone: "971501234567", custom: {} };
    const ctx = (await renderContext(tx))(who);
    return {
      count: n,
      sample: { name: who.name, phone: who.phone, real: !!first },
      ar: render(v.bodyAr, ctx).trim(),
      en: render(v.bodyEn || v.bodyAr, ctx).trim(),
      optOut: optOutLines((await getCompanySettings(tx)).campaigns),
    };
  });
}

export async function listCampaigns(actor: Actor) {
  if (!privileged(actor)) throw new CampaignError("not allowed");
  return withActor(actor, (tx) =>
    tx
      .select({ c: s.campaign, template: s.messageTemplate.name, number: s.whatsappNumber.label })
      .from(s.campaign)
      .leftJoin(s.messageTemplate, eq(s.messageTemplate.id, s.campaign.templateId))
      .leftJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.campaign.numberId))
      .orderBy(desc(s.campaign.createdAt)),
  );
}

/**
 * "Only the customers of these numbers": keeps the recipients who wrote to one of their
 * responsible's numbers (the ticked ones, or any when none is ticked), so the count is real.
 */
async function keepOwnersCustomers(tx: Tx, campaignId: string, numbers: string[]) {
  await tx.execute(sql`DELETE FROM campaign_recipient r USING contact ct WHERE r.campaign_id = ${campaignId} AND ct.id = r.contact_id AND NOT ${wroteToOwner(numbers)}`);
}
/** Whether customer "ct" wrote to one of their responsible's numbers. */
const wroteToOwner = (numbers: string[]) => sql`EXISTS (
    SELECT 1 FROM conversation cv JOIN whatsapp_number n ON n.id = cv.number_id
    WHERE cv.contact_id = ct.id AND NOT n.is_history AND n.status <> 'archive' AND n.type IN ('sales', 'customer_service', 'promotion')
      AND (n.owner_user_id = ct.owner_user_id OR EXISTS (SELECT 1 FROM number_handler h WHERE h.number_id = n.id AND h.user_id = ct.owner_user_id))
      AND EXISTS (SELECT 1 FROM message m WHERE m.conversation_id = cv.id AND m.direction = 'in')
      ${numbers.length ? sql`AND cv.number_id IN (${sql.join(numbers.map((x) => sql`${x}::uuid`), sql`, `)})` : sql``})`;

/** What the last confirmation shows before a launch: who gets it, who is left out, and who never recorded consent. */
export async function launchSummary(actor: Actor, v: { audience: CampaignAudience; sendFrom?: "number" | "owner"; ownerNumbers?: string[]; ownerOnly?: boolean }) {
  if (!privileged(actor)) throw new CampaignError("not allowed");
  const numbers = (v.ownerNumbers ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  const only = v.sendFrom === "owner" && v.ownerOnly ? sql`EXISTS (SELECT 1 FROM contact ct WHERE ct.id = ${CID} AND ${wroteToOwner(numbers)})` : undefined;
  return withActor(actor, async (tx) => {
    const [r] = await tx
      .select({ count: sql<number>`count(*)::int`, noConsent: sql<number>`count(*) FILTER (WHERE ${s.contact.consent} IS NULL)::int`, neverWrote: sql<number>`count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM conversation cv JOIN message m ON m.conversation_id = cv.id WHERE cv.contact_id = ${CID} AND m.direction = 'in'))::int` })
      .from(s.contact)
      .where(and(audienceWhere(v.audience, actor), only));
    const [o] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.contact).where(audienceWhere(v.audience, actor, true));
    return { ...r, optedOut: o.n };
  });
}

/** Creates a campaign and freezes its audience (who matches now). Starts it unless `draft`. */
export async function createCampaign(actor: Actor, v: { name: string; templateId?: string | null; numberId: string | null; sendFrom?: "number" | "owner"; ownerNumbers?: string[]; ownerOnly?: boolean; audience: CampaignAudience; startAt?: Date | null; draft?: boolean; /** The count the manager confirmed: a launch to another number of customers is refused. */ expected?: number; keepTemplateMedia?: boolean; schedule?: CampaignSchedule | null } & CampaignMessage) {
  if (!privileged(actor)) throw new CampaignError("not allowed");
  if (!v.name.trim()) throw new CampaignError("name required");
  if (!v.draft) {
    const { isDemoCompany, DEMO_REFUSED } = await import("@/lib/platform/demo");
    if (await isDemoCompany(actor.companyId)) throw new CampaignError(DEMO_REFUSED);
  }
  return withActor(actor, async (tx) => {
    const numberId = v.numberId || null;
    const [n] = numberId ? await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, numberId)) : [];
    // A draft may still miss its number, message and customers; a launch may not.
    // Any linked number may send (owner, 2026-12-26); the builder warns when it is not a promotion number.
    if ((numberId || !v.draft) && (!n || n.status === "archive")) throw new CampaignError("choose a linked number");
    const endAt = v.schedule?.endAt ? new Date(v.schedule.endAt) : null;
    if (endAt && endAt <= (v.startAt ?? new Date())) throw new CampaignError("end must be after start");
    // The message is frozen into the campaign: editing the template later does not change it.
    let msg = { bodyAr: v.bodyAr?.trim() || null, bodyEn: v.bodyEn?.trim() || null, attachmentPath: v.attachment?.path ?? null, attachmentMime: v.attachment?.mime ?? null, attachmentName: v.attachment?.name ?? null };
    if (v.templateId) {
      const [tpl] = await tx.select().from(s.messageTemplate).where(eq(s.messageTemplate.id, v.templateId));
      if (!tpl) throw new CampaignError("template not found");
      if (!msg.bodyAr && !msg.bodyEn && !msg.attachmentPath) msg = { bodyAr: tpl.bodyAr || null, bodyEn: tpl.bodyEn || null, attachmentPath: tpl.attachmentPath, attachmentMime: tpl.attachmentMime, attachmentName: tpl.attachmentName };
      else if (v.keepTemplateMedia && !msg.attachmentPath && tpl.attachmentPath) msg = { ...msg, attachmentPath: tpl.attachmentPath, attachmentMime: tpl.attachmentMime, attachmentName: tpl.attachmentName };
    }
    if (!v.draft && !msg.bodyAr && !msg.bodyEn && !msg.attachmentPath) throw new CampaignError("write the message");
    const stop = optOutLines((await getCompanySettings(tx)).campaigns);
    const [c] = await tx
      .insert(s.campaign)
      .values({ name: v.name.trim(), templateId: v.templateId ?? null, ...msg, optOutAr: stop?.ar ?? null, optOutEn: stop?.en ?? null, numberId, sendFrom: v.sendFrom === "owner" ? "owner" : "number", ownerNumbers: v.sendFrom === "owner" ? (v.ownerNumbers ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)) : [], ownerOnly: v.sendFrom === "owner" && !!v.ownerOnly, audience: v.audience, schedule: v.schedule ?? null, endAt, status: v.draft ? "draft" : "running", startAt: v.startAt ?? (v.draft ? null : new Date()), createdByUserId: actor.kind === "user" ? actor.userId : null })
      .returning();
    await tx.execute(sql`INSERT INTO campaign_recipient (company_id, campaign_id, contact_id)
      SELECT company_id, ${c.id}, id FROM contact WHERE ${audienceWhere(v.audience, actor)} ON CONFLICT DO NOTHING`);
    if (v.sendFrom === "owner" && v.ownerOnly) await keepOwnersCustomers(tx, c.id, v.ownerNumbers ?? []);
    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(s.campaignRecipient).where(eq(s.campaignRecipient.campaignId, c.id));
    // A draft may start empty: customers are added later from the customers page.
    if (!total && !v.draft) throw new CampaignError("no customers match");
    if (!v.draft && v.expected !== undefined && v.expected !== total) throw new CampaignError(`the audience changed: ${total}`);
    await tx.update(s.campaign).set({ total }).where(eq(s.campaign.id, c.id));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "campaign", entityId: c.id, action: "campaign.created", data: { name: c.name, total } });
    return { id: c.id, total };
  });
}

/**
 * Sends the campaign message once to one phone (usually the manager's own), so
 * they see it on a real phone before launching. Filled in with the same sample
 * customer as the preview. The phone becomes a customer if it is not one yet.
 */
export async function sendCampaignTest(
  actor: Actor,
  v: { numberId: string; phone: string; audience: CampaignAudience; bodyAr: string; bodyEn: string; lang: "ar" | "en"; file?: { data: Buffer; mime: string; name: string } | null },
) {
  if (!privileged(actor) || actor.kind !== "user") throw new CampaignError("not allowed");
  if (true) {
    const { isDemoCompany, DEMO_REFUSED } = await import("@/lib/platform/demo");
    if (await isDemoCompany(actor.companyId)) throw new CampaignError(DEMO_REFUSED);
  }
  const phone = normalizePhone(v.phone, await withActor(actor, companyDial))?.digits;
  if (!phone) throw new CampaignError("invalid phone");
  const p = await previewCampaign(actor, { audience: v.audience, bodyAr: v.bodyAr, bodyEn: v.bodyEn });
  if (!(v.lang === "en" ? p.en : p.ar) && !v.file) throw new CampaignError("write the message");
  const text = withOptOut(v.lang === "en" ? p.en : p.ar, v.lang === "en" && v.bodyEn.trim() ? p.optOut?.en : p.optOut?.ar);
  const convId = await withActor(actor, async (tx) => {
    const [n] = await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, v.numberId));
    if (!n || n.status === "archive") throw new CampaignError("choose a linked number");
    await tx.insert(s.contact).values({ phone, source: "campaign_test", ownerUserId: actor.userId }).onConflictDoNothing();
    const [c] = await tx.select({ id: s.contact.id }).from(s.contact).where(eq(s.contact.phone, phone));
    if (!c) throw new CampaignError("this phone belongs to a customer you cannot see");
    return conversationOn(tx, c.id, n.id);
  });
  const { sendInConversation } = await import("@/lib/inbox/service");
  const kind = v.file ? mediaKindOf(v.file.mime) : null;
  await sendInConversation(
    actor,
    convId,
    v.file && kind ? { kind, data: v.file.data, filename: v.file.name, mime: v.file.mime, caption: text || undefined } : { kind: "text", text },
    { exactChannel: true },
  );
  return { phone };
}

/** A campaign as the builder needs it, to edit a draft. */
export async function getCampaign(actor: Actor, id: string) {
  if (!privileged(actor)) throw new CampaignError("not allowed");
  return withActor(actor, async (tx) => (await tx.select().from(s.campaign).where(eq(s.campaign.id, id)))[0] ?? null);
}

/**
 * Saves changes to a draft: message, number, schedule and audience. Who gets it
 * is worked out again from the audience. With `launch` it starts as well.
 */
export async function updateDraft(
  actor: Actor,
  id: string,
  v: { name: string; templateId?: string | null; numberId: string | null; sendFrom?: "number" | "owner"; ownerNumbers?: string[]; ownerOnly?: boolean; audience: CampaignAudience; startAt?: Date | null; schedule?: CampaignSchedule | null; launch?: boolean; expected?: number; keepTemplateMedia?: boolean; keepMedia?: boolean } & CampaignMessage,
) {
  if (!privileged(actor)) throw new CampaignError("not allowed");
  if (!v.name.trim()) throw new CampaignError("name required");
  if (v.launch) {
    const { isDemoCompany, DEMO_REFUSED } = await import("@/lib/platform/demo");
    if (await isDemoCompany(actor.companyId)) throw new CampaignError(DEMO_REFUSED);
  }
  return withActor(actor, async (tx) => {
    const [c] = await tx.select().from(s.campaign).where(eq(s.campaign.id, id));
    if (!c) throw new CampaignError("not found");
    if (c.status !== "draft") throw new CampaignError("only a draft can be edited");
    const numberId = v.numberId || null;
    const [n] = numberId ? await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, numberId)) : [];
    if ((numberId || v.launch) && (!n || n.status === "archive")) throw new CampaignError("choose a linked number");
    const endAt = v.schedule?.endAt ? new Date(v.schedule.endAt) : null;
    if (endAt && endAt <= (v.startAt ?? new Date())) throw new CampaignError("end must be after start");
    let media = v.attachment
      ? { attachmentPath: v.attachment.path, attachmentMime: v.attachment.mime, attachmentName: v.attachment.name }
      : v.keepMedia
        ? { attachmentPath: c.attachmentPath, attachmentMime: c.attachmentMime, attachmentName: c.attachmentName }
        : { attachmentPath: null, attachmentMime: null, attachmentName: null };
    if (!media.attachmentPath && v.keepTemplateMedia && v.templateId) {
      const [tpl] = await tx.select().from(s.messageTemplate).where(eq(s.messageTemplate.id, v.templateId));
      if (tpl?.attachmentPath) media = { attachmentPath: tpl.attachmentPath, attachmentMime: tpl.attachmentMime, attachmentName: tpl.attachmentName };
    }
    const bodyAr = v.bodyAr?.trim() || null, bodyEn = v.bodyEn?.trim() || null;
    if (v.launch && !bodyAr && !bodyEn && !media.attachmentPath) throw new CampaignError("write the message");
    const stop = optOutLines((await getCompanySettings(tx)).campaigns);
    await tx
      .update(s.campaign)
      .set({ name: v.name.trim(), templateId: v.templateId ?? null, bodyAr, bodyEn, optOutAr: stop?.ar ?? null, optOutEn: stop?.en ?? null, ...media, numberId, sendFrom: v.sendFrom === "owner" ? "owner" : "number", ownerNumbers: v.sendFrom === "owner" ? (v.ownerNumbers ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)) : [], ownerOnly: v.sendFrom === "owner" && !!v.ownerOnly, audience: v.audience, schedule: v.schedule ?? null, endAt, startAt: v.startAt ?? (v.launch ? new Date() : null), status: v.launch ? "running" : "draft", nextBatchAt: null })
      .where(eq(s.campaign.id, id));
    await tx.delete(s.campaignRecipient).where(eq(s.campaignRecipient.campaignId, id));
    await tx.execute(sql`INSERT INTO campaign_recipient (company_id, campaign_id, contact_id)
      SELECT company_id, ${id}, id FROM contact WHERE ${audienceWhere(v.audience, actor)} ON CONFLICT DO NOTHING`);
    if (v.sendFrom === "owner" && v.ownerOnly) await keepOwnersCustomers(tx, id, v.ownerNumbers ?? []);
    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(s.campaignRecipient).where(eq(s.campaignRecipient.campaignId, id));
    if (!total && v.launch) throw new CampaignError("no customers match");
    if (v.launch && v.expected !== undefined && v.expected !== total) throw new CampaignError(`the audience changed: ${total}`);
    await tx.update(s.campaign).set({ total }).where(eq(s.campaign.id, id));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "campaign", entityId: id, action: v.launch ? "campaign.launched" : "campaign.edited", data: { total } });
    return { id, total };
  });
}

/** Saved (draft) campaigns, for "add to a saved campaign" on the customers page. */
export async function listDrafts(actor: Actor) {
  if (!privileged(actor)) return [];
  return withActor(actor, (tx) => tx.select({ id: s.campaign.id, name: s.campaign.name, total: s.campaign.total }).from(s.campaign).where(eq(s.campaign.status, "draft")).orderBy(desc(s.campaign.createdAt)));
}

/** Adds picked customers to a saved draft (opted-out and archived ones are left out). */
export async function addToDraft(actor: Actor, id: string, target: string[] | { query: string }) {
  if (!privileged(actor)) throw new CampaignError("not allowed");
  return withActor(actor, async (tx) => {
    const [c] = await tx.select().from(s.campaign).where(eq(s.campaign.id, id));
    if (!c) throw new CampaignError("not found");
    if (c.status !== "draft") throw new CampaignError("only a draft can be changed");
    // Picked customers are remembered by id; "all N results" by the customers page's filter.
    const audience = Array.isArray(target)
      ? { ...c.audience, extraIds: [...new Set([...(c.audience.extraIds ?? []), ...target])].slice(0, 5000) }
      : { ...c.audience, extraQueries: [...new Set([...(c.audience.extraQueries ?? []), target.query])].slice(0, 20) };
    const who = Array.isArray(target) ? inArray(s.contact.id, target.slice(0, 5000)) : contactWhere(actor, contactQueryFrom(target.query));
    const r = await tx.execute(sql`INSERT INTO campaign_recipient (company_id, campaign_id, contact_id)
      SELECT company_id, ${id}, id FROM contact WHERE ${and(eq(s.contact.dnd, false), isNull(s.contact.archivedAt), who)} ON CONFLICT DO NOTHING`);
    const [{ total }] = await tx.select({ total: sql<number>`count(*)::int` }).from(s.campaignRecipient).where(eq(s.campaignRecipient.campaignId, id));
    await tx.update(s.campaign).set({ total, audience }).where(eq(s.campaign.id, id));
    return { added: Number((r as { rowCount?: number }).rowCount ?? 0), total };
  });
}

/** running ⇄ paused, draft → running, anything open → cancelled. */
export async function setCampaignStatus(actor: Actor, id: string, to: "running" | "paused" | "cancelled") {
  if (!privileged(actor)) throw new CampaignError("not allowed");
  if (to === "running") {
    const { isDemoCompany, DEMO_REFUSED } = await import("@/lib/platform/demo");
    if (await isDemoCompany(actor.companyId)) throw new CampaignError(DEMO_REFUSED);
  }

  return withActor(actor, async (tx) => {
    const [c] = await tx.select().from(s.campaign).where(eq(s.campaign.id, id));
    if (!c) throw new CampaignError("not found");
    if (c.status === "done" || c.status === "cancelled") throw new CampaignError("campaign has ended");
    // Sending starts only from the builder's preview (owner, 2026-12-26): a draft is launched there.
    if (c.status === "draft" && to === "running") throw new CampaignError("launch a draft from its preview");
    const patch: Partial<typeof s.campaign.$inferInsert> = { status: to };
    if (to === "cancelled") {
      patch.finishedAt = new Date();
      // Messages queued but not sent yet are withdrawn too.
      await tx.execute(sql`UPDATE message SET status = 'cancelled' WHERE status = 'scheduled' AND id IN (SELECT message_id FROM campaign_recipient WHERE campaign_id = ${id} AND message_id IS NOT NULL)`);
    }
    if (to === "running") patch.nextBatchAt = null;
    await tx.update(s.campaign).set(patch).where(eq(s.campaign.id, id));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "campaign", entityId: id, action: `campaign.${to}`, data: {} });
  });
}

/** Start of the company's local day, as an instant. */
function localDayStart(now: Date, tz: string) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
  const sinceMidnight = (g("hour") * 3600 + g("minute") * 60 + g("second")) * 1000;
  return new Date(Math.floor(now.getTime() / 1000) * 1000 - sinceMidnight);
}

async function conversationOn(tx: Tx, contactId: string, numberId: string, quiet = false) {
  const [cv] = await tx
    .insert(s.conversation)
    // A chat opened by a campaign has no activity of its own until the customer answers.
    .values({ contactId, numberId, lastMessageAt: quiet ? null : new Date() })
    .onConflictDoUpdate({ target: [s.conversation.contactId, s.conversation.numberId, s.conversation.peerPhone], set: { contactId } })
    .returning({ id: s.conversation.id });
  return cv.id;
}

/**
 * One worker pass for one company: each due running campaign queues at most
 * one batch, spaced 20–60 s apart on the promotion number.
 */
export async function processCampaigns(companyId: string, db?: Db, opts: { now?: () => Date; random?: () => number; baseUrl?: string } = {}) {
  const now = (opts.now ?? (() => new Date()))();
  const random = opts.random ?? Math.random;
  return withSystem(
    companyId,
    async (tx) => {
      const due = await tx
        .select()
        .from(s.campaign)
        .where(and(eq(s.campaign.status, "running"), sql`coalesce(${s.campaign.startAt}, now()) <= ${now}`, sql`(${s.campaign.nextBatchAt} IS NULL OR ${s.campaign.nextBatchAt} <= ${now} OR ${s.campaign.endAt} <= ${now})`))
        .orderBy(asc(s.campaign.createdAt));
      if (!due.length) return 0;
      const st = await getCompanySettings(tx);
      const tz = st.region.timeZone;
      const [company] = await tx.select({ name: s.company.name, slug: s.company.slug }).from(s.company).where(eq(s.company.id, companyId));
      let queued = 0;
      for (const c of due) {
        const sc = resolveSchedule(c.schedule, st);
        if (sc.endAt && now >= sc.endAt) {
          // Past its end: whoever has not been reached is left out.
          const left = await tx
            .update(s.campaignRecipient)
            .set({ status: "skipped", reason: "campaign ended" })
            .where(and(eq(s.campaignRecipient.campaignId, c.id), eq(s.campaignRecipient.status, "pending")))
            .returning({ id: s.campaignRecipient.contactId });
          await tx.update(s.campaign).set({ status: "done", finishedAt: now, nextBatchAt: null, skipped: sql`${s.campaign.skipped} + ${left.length}` }).where(eq(s.campaign.id, c.id));
          continue;
        }
        if (!isOpenAt(sc.hours, tz, now)) {
          await tx.update(s.campaign).set({ nextBatchAt: nextOpenAt(sc.hours, tz, now) }).where(eq(s.campaign.id, c.id));
          continue;
        }
        const [num] = c.numberId ? await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, c.numberId)) : [];
        const own = c.bodyAr || c.bodyEn || c.attachmentPath;
        const [old] = !own && c.templateId ? await tx.select().from(s.messageTemplate).where(eq(s.messageTemplate.id, c.templateId)) : [];
        const tpl = own
          ? { bodyAr: c.bodyAr ?? "", bodyEn: c.bodyEn ?? "", attachmentPath: c.attachmentPath, attachmentMime: c.attachmentMime }
          : old;
        if (!num || num.status === "archive" || !tpl) {
          await tx.update(s.campaign).set({ status: "paused" }).where(eq(s.campaign.id, c.id));
          continue;
        }
        // The daily cap counts everything campaigns queued today on each number.
        const usedToday = new Map<string, number>();
        const today = async (numberId: string) => {
          if (!usedToday.has(numberId)) {
            const [{ n }] = await tx
              .select({ n: sql<number>`count(*)::int` })
              .from(s.campaignRecipient)
              .innerJoin(s.campaign, eq(s.campaign.id, s.campaignRecipient.campaignId))
              .where(and(sql`coalesce(${s.campaignRecipient.numberId}, ${s.campaign.numberId}) = ${numberId}`, eq(s.campaignRecipient.status, "queued"), gte(s.campaignRecipient.queuedAt, localDayStart(now, tz))));
            usedToday.set(numberId, n);
          }
          return usedToday.get(numberId)!;
        };
        const ownerMode = c.sendFrom === "owner";
        // A stream ("now"/"scheduled") queues up to 50 a pass and continues after the last one; a drip sends one batch.
        const room = ownerMode ? (sc.mode === "drip" ? sc.batchSize : 50) : Math.min(sc.mode === "drip" ? sc.batchSize : 50, sc.dailyCap - (await today(num.id)));
        if (room <= 0) {
          const tomorrow = new Date(localDayStart(now, tz).getTime() + 864e5);
          await tx.update(s.campaign).set({ nextBatchAt: nextOpenAt(sc.hours, tz, tomorrow) }).where(eq(s.campaign.id, c.id));
          continue;
        }
        const batch = await tx
          .select({ r: s.campaignRecipient, contact: s.contact })
          .from(s.campaignRecipient)
          .innerJoin(s.contact, eq(s.contact.id, s.campaignRecipient.contactId))
          .where(and(eq(s.campaignRecipient.campaignId, c.id), eq(s.campaignRecipient.status, "pending")))
          // Most recently active customers first; a fixed order, whatever plan the database picks.
          .orderBy(sql`${s.contact.lastActivityAt} DESC NULLS LAST`, s.contact.id)
          .limit(room)
          .for("update", { of: s.campaignRecipient, skipLocked: true });
        /**
         * Owner mode: the connected number of the customer's responsible employee (owned or worked on)
         * that the customer already wrote to, the most recent first; otherwise the campaign's number.
         */
        const ownerNumber = async (contactId: string, ownerId: string | null) => {
          if (!ownerId) return null;
          const r = await tx.execute<{ number_id: string }>(sql`
            SELECT cv.number_id FROM conversation cv JOIN whatsapp_number n ON n.id = cv.number_id
            WHERE cv.contact_id = ${contactId} AND n.status = 'connected' AND NOT n.is_history AND n.type IN ('sales', 'customer_service', 'promotion')
              AND (n.owner_user_id = ${ownerId} OR EXISTS (SELECT 1 FROM number_handler h WHERE h.number_id = n.id AND h.user_id = ${ownerId}))
              AND EXISTS (SELECT 1 FROM message m WHERE m.conversation_id = cv.id AND m.direction = 'in')
              ${c.ownerNumbers.length ? sql`AND cv.number_id IN (${sql.join(c.ownerNumbers.map((x) => sql`${x}::uuid`), sql`, `)})` : sql``}
            ORDER BY cv.last_message_at DESC NULLS LAST LIMIT 1`);
          return r.rows[0]?.number_id ?? null;
        };
        const fieldDefs = await contactFieldDefs(tx);
        // Each number keeps its own slow pace.
        const clock = new Map<string, number>();
        let at = now.getTime();
        let sent = 0, skipped = 0, waiting = 0;
        for (const { contact } of batch) {
          const done = (patch: Partial<typeof s.campaignRecipient.$inferInsert>) =>
            tx.update(s.campaignRecipient).set(patch).where(and(eq(s.campaignRecipient.campaignId, c.id), eq(s.campaignRecipient.contactId, contact.id)));
          if (contact.dnd) {
            await done({ status: "skipped", reason: "opted out" });
            skipped++;
            continue;
          }
          const english = contact.locale === "en" && !!tpl.bodyEn;
          const own = render((contact.locale === "en" && tpl.bodyEn) || tpl.bodyAr || tpl.bodyEn, {
            contact: { id: contact.id, name: contact.name, phone: contact.phone, custom: contact.custom as Record<string, unknown> },
            fields: fieldDefs,
            company: { ...company, legalName: st.company.legalNameAr, phone: st.company.phone, email: st.company.email, website: st.company.website, reviewLink: st.rating.reviewLink },
            baseUrl: opts.baseUrl ?? process.env.BETTER_AUTH_URL,
            dateFormat: st.region.dateFormat,
          }).trim();
          // A campaign made before the opt-out line existed gets the company's present one on all it still has to send.
          const stop = c.optOutAr || c.optOutEn ? { ar: c.optOutAr, en: c.optOutEn } : optOutLines(st.campaigns);
          const body = withOptOut(own, own || tpl.attachmentPath ? (english || (!tpl.bodyAr && !!tpl.bodyEn) ? stop?.en : stop?.ar) : null);
          if (!body && !tpl.attachmentPath) {
            await done({ status: "skipped", reason: "empty message" });
            skipped++;
            continue;
          }
          let via = num.id;
          if (ownerMode) {
            const mine = await ownerNumber(contact.id, contact.ownerUserId);
            if (!mine && c.ownerOnly) {
              await done({ status: "skipped", reason: "not a customer of the chosen numbers" });
              skipped++;
              continue;
            }
            if (mine && (await today(mine)) < sc.dailyCap) via = mine;
            else if (mine && c.ownerOnly) {
              waiting++; // its number is full today; it waits rather than going out from another number
              continue;
            }
            if (via === num.id && (await today(num.id)) >= sc.dailyCap) {
              waiting++; // every number this customer could get it from is full today: next pass
              continue;
            }
          }
          const t0 = (clock.get(via) ?? now.getTime()) + (sc.gapMin + Math.floor(random() * (sc.gapMax - sc.gapMin + 1))) * 1000;
          if (sc.endAt && t0 >= sc.endAt.getTime()) break;
          clock.set(via, t0);
          at = Math.max(at, t0);
          usedToday.set(via, (await today(via)) + 1);
          const conv = await conversationOn(tx, contact.id, via, true);
          const mime = tpl.attachmentMime ?? "application/octet-stream";
          const [m] = await tx
            .insert(s.message)
            .values({
              conversationId: conv,
              origin: "campaign",
              direction: "out",
              kind: tpl.attachmentPath ? mediaKindOf(mime) : "text",
              body: body || null,
              mediaPath: tpl.attachmentPath ? `file:${tpl.attachmentPath}` : null,
              mediaMime: tpl.attachmentPath ? mime : null,
              status: "scheduled",
              scheduledAt: new Date(t0),
            })
            .returning({ id: s.message.id });
          await done({ status: "queued", messageId: m.id, queuedAt: now, numberId: via });
          sent++;
        }
        queued += sent;
        const [{ left }] = await tx.select({ left: sql<number>`count(*)::int` }).from(s.campaignRecipient).where(and(eq(s.campaignRecipient.campaignId, c.id), eq(s.campaignRecipient.status, "pending")));
        const waitMin = sc.mode === "drip" ? sc.waitMin + Math.floor(random() * (sc.waitMax - sc.waitMin + 1)) : 0;
        await tx
          .update(s.campaign)
          .set({
            sent: sql`${s.campaign.sent} + ${sent}`,
            skipped: sql`${s.campaign.skipped} + ${skipped}`,
            ...(left === 0
              ? { status: "done", finishedAt: now, nextBatchAt: null }
              : sent === 0 && waiting > 0
                ? { nextBatchAt: nextOpenAt(sc.hours, tz, new Date(localDayStart(now, tz).getTime() + 864e5)) } // all full today
                : { nextBatchAt: new Date(Math.max(at, now.getTime()) + waitMin * 60_000) }),
          })
          .where(eq(s.campaign.id, c.id));
      }
      return queued;
    },
    db,
  );
}

/** A customer wrote an opt-out word: stop all bulk and automated sending to them. */
export async function applyOptOut(tx: Tx, contactId: string, text: string | null) {
  if (!text) return false;
  const words = (await getCompanySettings(tx)).campaigns.optOutKeywords.map((w) => w.trim().toLowerCase()).filter(Boolean);
  const said = text.trim().toLowerCase().replace(/[.!؟?]+$/, "");
  if (!words.includes(said)) return false;
  const r = await tx.update(s.contact).set({ dnd: true, dndAt: new Date(), updatedAt: new Date() }).where(and(eq(s.contact.id, contactId), eq(s.contact.dnd, false))).returning({ id: s.contact.id });
  if (r.length) await tx.insert(s.auditLog).values({ entity: "contact", entityId: contactId, action: "dnd.opt_out", data: { word: said } });
  return r.length > 0;
}

