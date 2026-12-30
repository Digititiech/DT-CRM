/**
 * Automation engine: Trigger → When (conditions, all/any) → Then (actions in
 * order) → Otherwise (optional). Runs in the worker as the "system" role inside
 * one company. Messages are never sent directly: they become scheduled messages
 * with random spacing per number, delivered by the existing slow sender.
 */
import { QR_TYPES } from "@/lib/channels";
import { getCompanySettings, nextOpenAt, type CompanySettings } from "@/lib/settings/company";
import { and, asc, desc, eq, inArray, lte, ne, sql } from "drizzle-orm";
import { withSystem, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import type { SendFrom, RuleAction, RuleCondition } from "@/db/schema";
import { render, type RenderContext } from "@/lib/templates/render";
import { DEFAULT_ASSIGNEE_KEY } from "@/lib/inbox/ingest";
import { emit, type Trigger } from "./emit";
import { applyTitleTemplate } from "@/lib/work/title-apply";
import { contactFieldDefs } from "@/lib/contacts/fields-admin";
import type { FieldDef } from "@/lib/work/defaults";

type Payload = Record<string, unknown> & { contactId?: string; workItemId?: string; conversationId?: string; depth?: number };
export type Ctx = {
  payload: Payload;
  contact: (typeof s.contact.$inferSelect & { tags: string[]; ownerName?: string | null }) | null;
  item: (typeof s.workItem.$inferSelect & { typeKey: string; typeName: string }) | null;
  company: { name: string; slug: string };
  settings: CompanySettings;
  fields?: FieldDef[];
  /** More text variables (flows). */
  extra?: (key: string) => string | undefined;
};
export type RunOptions = { random?: () => number; now?: () => Date; baseUrl?: string };

const MAX_DEPTH = 3;

export async function loadCtx(tx: Tx, companyId: string, payload: Payload): Promise<Ctx> {
  const [company] = await tx.select({ name: s.company.name, slug: s.company.slug }).from(s.company).where(eq(s.company.id, companyId));
  let item: Ctx["item"] = null;
  if (payload.workItemId) {
    const [r] = await tx
      .select({ w: s.workItem, typeKey: s.workItemType.key, typeName: s.workItemType.nameAr })
      .from(s.workItem)
      .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
      .where(eq(s.workItem.id, payload.workItemId));
    if (r) item = { ...r.w, typeKey: r.typeKey, typeName: r.typeName };
  }
  const contactId = payload.contactId ?? item?.contactId;
  let contact: Ctx["contact"] = null;
  if (contactId) {
    const [c] = await tx.select().from(s.contact).where(eq(s.contact.id, contactId));
    if (c) {
      const tags = await tx.select({ name: s.tag.name }).from(s.contactTag).innerJoin(s.tag, eq(s.tag.id, s.contactTag.tagId)).where(eq(s.contactTag.contactId, c.id));
      const [o] = c.ownerUserId ? await tx.select({ name: s.user.name }).from(s.user).where(eq(s.user.id, c.ownerUserId)) : [];
      contact = { ...c, tags: tags.map((t) => t.name), ownerName: o?.name ?? null };
    }
  }
  const settings = await getCompanySettings(tx);
  return { payload, contact, item, company, settings, fields: await contactFieldDefs(tx) };
}

/** Reads a condition's left side from the context. */
function valueOf(ctx: Ctx, field: string): unknown {
  const p = ctx.payload;
  if (field === "contact.owner") return ctx.contact?.ownerUserId ?? null;
  if (field === "contact.dnd") return ctx.contact?.dnd ? "true" : "false";
  if (field === "contact.source") return ctx.contact?.source ?? null;
  if (field === "contact.name") return ctx.contact?.name ?? null;
  if (field === "item.type") return ctx.item?.typeKey ?? (p.typeKey as string) ?? null;
  if (field === "item.stage") return ctx.item?.stage ?? null;
  if (field === "item.status") return ctx.item?.status ?? null;
  if (field === "item.source") return ctx.item?.source ?? null;
  if (field === "item.assignee") return ctx.item?.assigneeUserId ?? null;
  if (field.startsWith("item.field.")) return (ctx.item?.data as Record<string, unknown> | undefined)?.[field.slice(11)] ?? null;
  if (field.startsWith("form.")) return (p.answers as Record<string, unknown> | undefined)?.[field.slice(5)] ?? null;
  if (field === "message.text") return p.text ?? null;
  if (field === "message.first") return p.firstMessage ? "true" : "false";
  if (field === "event.to") return p.to ?? null;
  if (field === "event.from") return p.from ?? null;
  if (field === "number.id") return p.numberId ?? null;
  return null;
}

export function check(ctx: Ctx, c: RuleCondition): boolean {
  if (c.op === "has_tag") return !!ctx.contact?.tags.some((t) => t.toLowerCase() === (c.value ?? "").toLowerCase());
  if (c.op === "no_tag") return !ctx.contact?.tags.some((t) => t.toLowerCase() === (c.value ?? "").toLowerCase());
  const v = valueOf(ctx, c.field);
  const empty = v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);
  if (c.op === "set") return !empty;
  if (c.op === "unset") return empty;
  if (empty) return c.op === "neq";
  const sv = Array.isArray(v) ? v.map(String) : [String(v)];
  // "setting:goodRating" compares against the company's rating threshold.
  const want = c.value === "setting:goodRating" ? String(ctx.settings?.rating?.goodRating ?? 4) : (c.value ?? "");
  if (c.op === "eq") return sv.some((x) => x === want);
  if (c.op === "neq") return sv.every((x) => x !== want);
  if (c.op === "contains") return sv.some((x) => x.toLowerCase().includes(want.toLowerCase()));
  const n = Number(v), w = Number(want);
  if (!Number.isFinite(n) || !Number.isFinite(w)) return false;
  return c.op === "gte" ? n >= w : n <= w;
}

function filterMatches(filter: Record<string, string>, p: Payload) {
  return Object.entries(filter).every(([k, v]) => !v || String(p[k] ?? "") === v);
}

async function ensureTag(tx: Tx, name: string) {
  await tx.insert(s.tag).values({ name }).onConflictDoNothing();
  const [t] = await tx.select({ id: s.tag.id }).from(s.tag).where(eq(s.tag.name, name));
  return t.id;
}

const canSend = and(ne(s.whatsappNumber.status, "archive"), ne(s.whatsappNumber.type, "promotion"), inArray(s.whatsappNumber.type, [...QR_TYPES]));

/** The customer's channel on one number, made when missing. */
async function channelOn(tx: Tx, contactId: string, numberId: string) {
  const [have] = await tx.select({ id: s.conversation.id }).from(s.conversation).where(and(eq(s.conversation.contactId, contactId), eq(s.conversation.numberId, numberId))).orderBy(sql`${s.conversation.lastMessageAt} DESC NULLS LAST`).limit(1);
  if (have) return have.id;
  const [made] = await tx.insert(s.conversation).values({ contactId, numberId }).onConflictDoNothing().returning({ id: s.conversation.id });
  return made?.id ?? null;
}

/**
 * The channel an automatic message goes out on.
 *  chat   the one the event came from, else the newest, else the responsible's (or a shared) number
 *  owner  a number of the customer's responsible employee (who is the card's too): the one the customer already
 *         writes to, their default, the one they own, any they work on; connected ones first
 *  <id>   exactly that number
 * `note` says when the choice could not be kept, for the run log.
 */
async function conversationFor(tx: Tx, ctx: Ctx, from: SendFrom = "chat"): Promise<{ id: string; note?: string } | null> {
  const c = ctx.contact!;
  let note: string | undefined;
  if (from !== "chat" && from !== "owner") {
    const [n] = await tx.select({ id: s.whatsappNumber.id }).from(s.whatsappNumber).where(and(eq(s.whatsappNumber.id, from), ne(s.whatsappNumber.status, "archive"), inArray(s.whatsappNumber.type, [...QR_TYPES])));
    const id = n && (await channelOn(tx, c.id, n.id));
    return id ? { id } : null; // a number that was removed: say so, never send from another
  }
  if (from === "owner") {
    const mine = c.ownerUserId
      ? (await tx.execute<{ id: string }>(sql`
          SELECT n.id FROM whatsapp_number n JOIN "user" u ON u.id = ${c.ownerUserId}
          WHERE n.status <> 'archive' AND n.type IN ('sales', 'customer_service')
            AND (n.owner_user_id = u.id OR EXISTS (SELECT 1 FROM number_handler h WHERE h.number_id = n.id AND h.user_id = u.id))
          ORDER BY (n.status = 'connected') DESC,
            (SELECT max(cv.last_message_at) FROM conversation cv WHERE cv.contact_id = ${c.id} AND cv.number_id = n.id) DESC NULLS LAST,
            (n.id = u.default_number_id) DESC NULLS LAST, (n.owner_user_id = u.id) DESC NULLS LAST, n.label
          LIMIT 1`)).rows[0]
      : undefined;
    const id = mine && (await channelOn(tx, c.id, mine.id));
    if (id) return { id };
    note = "the responsible employee has no number: sent from the customer's chat";
  }
  if (ctx.payload.conversationId) {
    // The number may have been removed since the event.
    const [live] = await tx.select({ id: s.conversation.id }).from(s.conversation).innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId)).where(and(eq(s.conversation.id, ctx.payload.conversationId), ne(s.whatsappNumber.status, "archive")));
    if (live) return { id: live.id, note };
  }
  const [last] = await tx
    .select({ id: s.conversation.id })
    .from(s.conversation)
    .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
    .where(and(eq(s.conversation.contactId, c.id), canSend))
    .orderBy(sql`${s.conversation.lastMessageAt} DESC NULLS LAST`)
    .limit(1);
  if (last) return { id: last.id, note };
  const numbers = await tx.select({ id: s.whatsappNumber.id, ownerUserId: s.whatsappNumber.ownerUserId, type: s.whatsappNumber.type }).from(s.whatsappNumber).where(canSend);
  const pick = numbers.find((n) => n.ownerUserId && n.ownerUserId === c.ownerUserId) ?? numbers.find((n) => n.type === "customer_service") ?? numbers[0];
  const id = pick && (await channelOn(tx, c.id, pick.id));
  return id ? { id, note } : null;
}

/** When the next automated message on this number may go: after the last queued one, plus 20–60 s. */
/**
 * Automatic messages waiting in the slow-send queue (automations, API, finance). Messages an
 * employee scheduled for later are not part of the queue and never hold it back.
 */
export const AUTO_QUEUED = sql`(m.origin IN ('automation', 'api', 'finance') OR (m.origin IS NULL AND m.sent_by_user_id IS NULL))`;

/**
 * Re-times the company's waiting automatic messages after the sending hours or the
 * "working hours only" switch change: each number's queue starts again from now, paced
 * 20–60 s apart, inside the hours only when the switch is on.
 */
export async function retimeAutoQueue(tx: Tx, settings: CompanySettings, now = new Date(), random: () => number = Math.random) {
  const rows = await tx.execute<{ id: string; number_id: string }>(sql`
    SELECT m.id, c.number_id FROM message m JOIN conversation c ON c.id = m.conversation_id
    WHERE m.status = 'scheduled' AND ${AUTO_QUEUED}
    ORDER BY c.number_id, m.scheduled_at, m.created_at`).then((x) => x.rows);
  const wh = { ...settings.region };
  const last = new Map<string, Date>();
  for (const r of rows) {
    const prev = last.get(r.number_id) ?? now;
    const at = inHours(wh, new Date(prev.getTime() + (20 + Math.floor(random() * 41)) * 1000));
    last.set(r.number_id, at);
    await tx.update(s.message).set({ scheduledAt: at }).where(eq(s.message.id, r.id));
  }
  return rows.length;
}

async function nextSlot(tx: Tx, conversationId: string, now: Date, random: () => number) {
  const [r] = await tx.execute<{ last: Date | null }>(sql`
    SELECT max(m.scheduled_at) AS last FROM message m JOIN conversation c ON c.id = m.conversation_id
    WHERE c.number_id = (SELECT number_id FROM conversation WHERE id = ${conversationId}) AND m.status = 'scheduled'
      AND ${AUTO_QUEUED}`).then((x) => x.rows);
  const base = r?.last && new Date(r.last) > now ? new Date(r.last) : now;
  return new Date(base.getTime() + (20 + Math.floor(random() * 41)) * 1000);
}

export function renderCtx(ctx: Ctx, baseUrl?: string): RenderContext {
  return {
    contact: ctx.contact ? { id: ctx.contact.id, name: ctx.contact.name, phone: ctx.contact.phone, custom: ctx.contact.custom as Record<string, unknown> } : undefined,
    fields: ctx.fields,
    user: ctx.contact?.ownerName ? { name: ctx.contact.ownerName } : undefined,
    request: ctx.item ? { ref: ctx.item.ref, type: ctx.item.typeName, stage: ctx.item.stage } : undefined,
    company: {
      ...ctx.company,
      legalName: ctx.settings.company.legalNameAr || null,
      phone: ctx.settings.company.phone,
      email: ctx.settings.company.email,
      website: ctx.settings.company.website,
      reviewLink: ctx.settings.rating.reviewLink,
    },
    baseUrl,
    extra: ctx.extra,
    dateFormat: ctx.settings.region.dateFormat,
  };
}

/** Runs actions from `step`; returns the step to resume at (after a wait) or null when finished. */
export async function runActions(tx: Tx, ctx: Ctx, actions: RuleAction[], step: number, log: string[], opts: Required<RunOptions>): Promise<{ resumeAt: number; minutes: number } | null> {
  for (let i = step; i < actions.length; i++) {
    const a = actions[i];
    const c = ctx.contact;
    switch (a.type) {
      case "wait":
        return { resumeAt: i + 1, minutes: Math.max(1, Math.min(a.minutes, 60 * 24 * 30)) };
      case "send_template":
      case "send_text": {
        if (!c) { log.push(`${a.type}: no customer`); break; }
        if (c.dnd) { log.push(`${a.type}: skipped, do not disturb`); break; }
        let body = a.type === "send_text" ? a.text : "";
        let attach: { path: string; mime: string } | null = null;
        if (a.type === "send_template") {
          const [tpl] = await tx.select().from(s.messageTemplate).where(eq(s.messageTemplate.id, a.templateId));
          if (!tpl) { log.push("send_template: template missing"); break; }
          body = (c.locale === "en" && tpl.bodyEn) || tpl.bodyAr || tpl.bodyEn;
          if (tpl.attachmentPath) attach = { path: tpl.attachmentPath, mime: tpl.attachmentMime ?? "application/octet-stream" };
        }
        const text = render(body, renderCtx(ctx, opts.baseUrl)).trim();
        if (!text && !attach) { log.push(`${a.type}: empty message`); break; }
        const to = await conversationFor(tx, ctx, a.from || "chat");
        if (!to) { log.push(`${a.type}: no WhatsApp number`); break; }
        if (to.note) log.push(`${a.type}: ${to.note}`);
        const conv = to.id;
        const wh = ctx.settings.region;
        const at = inHours(wh, await nextSlot(tx, conv, opts.now(), opts.random));
        await tx.insert(s.message).values({
          conversationId: conv,
          origin: "automation",
          direction: "out",
          kind: attach ? (attach.mime.startsWith("image/") ? "image" : "document") : "text",
          body: text || null,
          mediaPath: attach ? `file:${attach.path}` : null,
          mediaMime: attach?.mime ?? null,
          status: "scheduled",
          scheduledAt: at,
        });
        log.push(`${a.type}: queued for ${at.toISOString()}`);
        break;
      }
      case "add_tag":
      case "remove_tag": {
        if (!c) break;
        const tagId = await ensureTag(tx, a.tag);
        if (a.type === "add_tag") await tx.insert(s.contactTag).values({ contactId: c.id, tagId }).onConflictDoNothing();
        else await tx.delete(s.contactTag).where(and(eq(s.contactTag.contactId, c.id), eq(s.contactTag.tagId, tagId)));
        c.tags = a.type === "add_tag" ? [...new Set([...c.tags, a.tag])] : c.tags.filter((t) => t !== a.tag);
        log.push(`${a.type}: ${a.tag}`);
        break;
      }
      case "create_task": {
        const assignee = a.assignee === "owner" ? c?.ownerUserId : a.assignee === "item_assignee" ? ctx.item?.assigneeUserId : a.assignee;
        if (!assignee) { log.push("create_task: nobody to assign"); break; }
        const title = render(a.title, renderCtx(ctx, opts.baseUrl));
        await tx.insert(s.task).values({
          title,
          assigneeUserId: assignee,
          contactId: c?.id ?? null,
          workItemId: ctx.item?.id ?? null,
          source: "automation",
          dueAt: a.dueHours ? new Date(opts.now().getTime() + a.dueHours * 3600e3) : null,
        });
        await tx.insert(s.notification).values({ userId: assignee, kind: "task.assigned", title, link: "/tasks" });
        log.push(`create_task: ${title}`);
        break;
      }
      case "notify": {
        const ids = new Set<string>();
        for (const u of a.users) {
          if (u === "owner" && c?.ownerUserId) ids.add(c.ownerUserId);
          else if (u === "item_assignee" && ctx.item?.assigneeUserId) ids.add(ctx.item.assigneeUserId);
          else if (u === "managers") (await tx.select({ id: s.user.id }).from(s.user).where(and(inArray(s.user.role, ["admin", "manager"]), eq(s.user.active, true)))).forEach((x) => ids.add(x.id));
          else if (u === "rating_alert") {
            const chosen = ctx.settings.rating.lowRatingAlertUsers;
            if (chosen.length) chosen.forEach((x) => ids.add(x));
            else (await tx.select({ id: s.user.id }).from(s.user).where(and(inArray(s.user.role, ["admin", "manager"]), eq(s.user.active, true)))).forEach((x) => ids.add(x.id));
          } else if (u === "intake_alert") ctx.settings.customers.intakeAlertUsers.forEach((x) => ids.add(x));
          else if (u && !["owner", "item_assignee", "managers"].includes(u)) ids.add(u);
        }
        const text = render(a.text, renderCtx(ctx, opts.baseUrl));
        const link = ctx.item ? `/work/item/${ctx.item.id}` : c ? `/contacts/${c.id}` : null;
        if (ids.size) await tx.insert(s.notification).values([...ids].map((userId) => ({ userId, kind: "automation", title: text.slice(0, 120), body: text, link })));
        log.push(`notify: ${ids.size}`);
        break;
      }
      case "assign_owner": {
        if (!c) break;
        const to = a.userId === "default" ? (((await tx.select({ value: s.setting.value }).from(s.setting).where(eq(s.setting.key, DEFAULT_ASSIGNEE_KEY)))[0]?.value as string) || null) : a.userId;
        if (!to || to === c.ownerUserId) { log.push("assign_owner: nothing to change"); break; }
        await tx.update(s.contact).set({ ownerUserId: to, updatedAt: new Date() }).where(eq(s.contact.id, c.id));
        await tx.insert(s.notification).values({ userId: to, kind: "contact_assigned", title: "عميل مسند لك", body: c.name ?? `+${c.phone}`, link: `/contacts/${c.id}` });
        await tx.insert(s.auditLog).values({ actorUserId: null, entity: "contact", entityId: c.id, action: "owner_assigned", data: { from: c.ownerUserId, to, by: "automation" } });
        c.ownerUserId = to;
        log.push(`assign_owner: ${to}`);
        break;
      }
      case "create_item": {
        if (!c) break;
        const [type] = await tx.select().from(s.workItemType).where(eq(s.workItemType.key, a.typeKey));
        if (!type) { log.push(`create_item: unknown type ${a.typeKey}`); break; }
        const stages = type.stages as { key: string }[];
        const [w] = await tx
          .insert(s.workItem)
          .values({ typeId: type.id, contactId: c.id, stage: stages[0]?.key ?? "new", title: a.title ? render(a.title, renderCtx(ctx, opts.baseUrl)) : null, assigneeUserId: c.ownerUserId, source: "automation", lastActivityAt: new Date() })
          .returning({ id: s.workItem.id, ref: s.workItem.ref });
        await applyTitleTemplate(tx, w.id);
        if ((ctx.payload.depth ?? 0) < MAX_DEPTH) await emit(tx, "item.created", { workItemId: w.id, contactId: c.id, typeKey: type.key, depth: (ctx.payload.depth ?? 0) + 1 });
        log.push(`create_item: #${w.ref}`);
        break;
      }
      case "move_stage": {
        if (!ctx.item) { log.push("move_stage: no request"); break; }
        if (ctx.item.stage === a.stage) break;
        await tx.update(s.workItem).set({ stage: a.stage, lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(s.workItem.id, ctx.item.id));
        await tx.insert(s.auditLog).values({ actorUserId: null, entity: "work_item", entityId: ctx.item.id, action: "stage_changed", data: { from: ctx.item.stage, to: a.stage, by: "automation" } });
        if ((ctx.payload.depth ?? 0) < MAX_DEPTH)
          await emit(tx, "item.stage_changed", { workItemId: ctx.item.id, contactId: ctx.item.contactId, from: ctx.item.stage, to: a.stage, depth: (ctx.payload.depth ?? 0) + 1 });
        ctx.item.stage = a.stage;
        log.push(`move_stage: ${a.stage}`);
        break;
      }
      case "add_note": {
        if (!ctx.item) { log.push("add_note: no request"); break; }
        await tx.insert(s.workItemNote).values({ workItemId: ctx.item.id, userId: null, body: render(a.text, renderCtx(ctx, opts.baseUrl)) });
        log.push("add_note");
        break;
      }
    }
  }
  return null;
}

/** Processes due automation jobs for one company. Returns how many jobs ran. */
export async function processAutomations(companyId: string, db?: Db, options: RunOptions = {}) {
  const opts: Required<RunOptions> = { random: options.random ?? Math.random, now: options.now ?? (() => new Date()), baseUrl: options.baseUrl ?? (process.env.BETTER_AUTH_URL ?? "") };
  const due = await withSystem(
    companyId,
    (tx) =>
      tx
        .select({ id: s.automationJob.id })
        .from(s.automationJob)
        .where(and(eq(s.automationJob.status, "pending"), lte(s.automationJob.runAt, opts.now())))
        .orderBy(asc(s.automationJob.runAt), asc(s.automationJob.createdAt))
        .limit(100),
    db,
  );
  let ran = 0;
  for (const { id } of due) {
    await withSystem(
      companyId,
      async (tx) => {
        const [job] = await tx.select().from(s.automationJob).where(and(eq(s.automationJob.id, id), eq(s.automationJob.status, "pending"))).for("update", { skipLocked: true });
        if (!job) return;
        const log: string[] = [];
        try {
          await tx.transaction(async (sp) => {
            const ctx = await loadCtx(sp, companyId, job.payload as Payload);
            const runRule = async (rule: typeof s.automationRule.$inferSelect, branch: "then" | "else", step: number) => {
              const actions = (branch === "then" ? rule.actions : rule.elseActions) as RuleAction[];
              log.push(`rule "${rule.name}" → ${branch}`);
              const wait = await runActions(sp, ctx, actions, step, log, opts);
              if (wait)
                await sp.insert(s.automationJob).values({ event: job.event, payload: job.payload, ruleId: rule.id, branch, step: wait.resumeAt, runAt: new Date(opts.now().getTime() + wait.minutes * 60e3) });
              await sp.update(s.automationRule).set({ runs: sql`${s.automationRule.runs} + 1`, lastRunAt: opts.now() }).where(eq(s.automationRule.id, rule.id));
            };
            if (job.ruleId) {
              const [rule] = await sp.select().from(s.automationRule).where(and(eq(s.automationRule.id, job.ruleId), eq(s.automationRule.active, true)));
              if (rule) await runRule(rule, (job.branch as "then" | "else") ?? "then", job.step);
              else log.push("rule off or deleted");
            } else {
              // A new event also goes to the company's outgoing webhooks.
              const { queueWebhooks } = await import("@/lib/integrations/service");
              const n = await queueWebhooks(sp, job.event, job.payload as Record<string, unknown>);
              if (n) log.push(`webhooks: ${n} queued`);
              // …and to the company's flows (automation v2): goals reached first, then new runs.
              const { onFlowEvent } = await import("@/lib/flows/start");
              const started = await onFlowEvent(sp, companyId, job.event, job.payload as Record<string, unknown>, job.id, opts.now());
              if (started) log.push(`flows: ${started} started`);
              const rules = await sp
                .select()
                .from(s.automationRule)
                .where(and(eq(s.automationRule.trigger, job.event as Trigger), eq(s.automationRule.active, true)))
                .orderBy(asc(s.automationRule.position), asc(s.automationRule.createdAt));
              if (!rules.length) log.push("no active rule for this event");
              for (const rule of rules) {
                if (!filterMatches(rule.triggerFilter as Record<string, string>, { ...ctx.payload, typeKey: ctx.payload.typeKey ?? ctx.item?.typeKey })) {
                  log.push(`rule "${rule.name}": skipped, the trigger filter does not match`);
                  continue;
                }
                const conds = rule.conditions as RuleCondition[];
                const ok = !conds.length || (rule.match === "any" ? conds.some((c) => check(ctx, c)) : conds.every((c) => check(ctx, c)));
                if (ok) await runRule(rule, "then", 0);
                else if ((rule.elseActions as RuleAction[]).length) await runRule(rule, "else", 0);
                else log.push(`rule "${rule.name}": skipped, conditions not met`);
              }
            }
            await sp.update(s.automationJob).set({ status: "done", log, attempts: job.attempts + 1 }).where(eq(s.automationJob.id, id));
          });
        } catch (e) {
          await tx
            .update(s.automationJob)
            .set({ status: job.attempts >= 2 ? "failed" : "pending", attempts: job.attempts + 1, error: e instanceof Error ? e.message : String(e), runAt: new Date(opts.now().getTime() + 60e3), log })
            .where(eq(s.automationJob.id, id));
        }
      },
      db,
    );
    ran++;
  }
  return ran;
}


/**
 * Queues a text to a customer the way automations do: on their conversation (owner's number
 * first), inside working hours, spaced out like every automated send. Used by the public API.
 */
/** The send time: the next open working hour, unless the company turned that off. */
const inHours = (wh: { workingHours: Parameters<typeof nextOpenAt>[0]; timeZone: string; sendInHoursOnly?: boolean }, at: Date) =>
  wh.sendInHoursOnly === false ? at : nextOpenAt(wh.workingHours, wh.timeZone, at);

export async function queueTextToContact(tx: Tx, companyId: string, contactId: string, text: string, now = new Date(), by: { origin?: string; userId?: string | null; from?: SendFrom } = {}) {
  const ctx = await loadCtx(tx, companyId, { contactId } as Payload);
  if (!ctx.contact) throw new Error("customer not found");
  if (ctx.contact.dnd) throw new Error("the customer asked not to be contacted");
  const conv = (await conversationFor(tx, ctx, by.from || "chat"))?.id;
  if (!conv) throw new Error("no WhatsApp number to send from");
  const wh = ctx.settings.region;
  const at = inHours(wh, await nextSlot(tx, conv, now, Math.random));
  const [m] = await tx.insert(s.message).values({ conversationId: conv, direction: "out", kind: "text", body: text, status: "scheduled", scheduledAt: at, origin: by.origin ?? "automation", sentByUserId: by.userId ?? null }).returning({ id: s.message.id });
  return { messageId: m.id, scheduledAt: at };
}
