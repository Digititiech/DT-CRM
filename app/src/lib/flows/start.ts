/** Starting and stopping runs: from events, on a schedule, around dates, by hand. */
import { and, count, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { withSystem, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { contactQueryFrom, contactWhere } from "@/lib/contacts/list";
import { companyHas } from "@/lib/permissions/features";
import { getCompanySettings } from "@/lib/settings/company";
import { loadFlowCtx, passes } from "./context";
import { addDays, dayDiff, dayOf, localDay, nextFire } from "./time";
import type { FlowCursor, FlowDef, FlowRefs, FlowTrigger } from "./types";

/** Flows that start each other: how long such a chain may get. */
export const MAX_DEPTH = 3;
/** The same flow for the same customer this often within an hour is a loop, not work. */
export const LOOP_RUNS = 20;
/** A timed flow is not a campaign: more customers than this at once must be sent by a person as a campaign. */
export const MAX_AUDIENCE = 1000;

const SETTINGS_KEY = "settings.flows";
export type FlowSettings = { paused: boolean; dailyCap: number };
export async function getFlowSettings(tx: Tx): Promise<FlowSettings> {
  const [r] = await tx.select({ value: s.setting.value }).from(s.setting).where(eq(s.setting.key, SETTINGS_KEY));
  const v = (r?.value ?? {}) as Partial<FlowSettings>;
  return { paused: v.paused === true, dailyCap: Number.isInteger(v.dailyCap) ? Math.min(50, Math.max(1, v.dailyCap!)) : 5 };
}
export async function saveFlowSettings(tx: Tx, v: Partial<FlowSettings>) {
  const value = { ...(await getFlowSettings(tx)), ...v };
  await tx.insert(s.setting).values({ key: SETTINGS_KEY, value }).onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value } });
  return getFlowSettings(tx);
}

export async function flowsAllowed(tx: Tx, companyId: string) {
  const [c] = await tx.select({ features: s.company.features }).from(s.company).where(eq(s.company.id, companyId));
  return companyHas((c?.features ?? {}) as Record<string, boolean>, "flows");
}

type FlowRow = typeof s.flow.$inferSelect;
type StartInput = { refs: FlowRefs; key: string; by: "event" | "schedule" | "date" | "manual" | "api"; depth?: number; now: Date; checked?: boolean };

export async function alertAdmins(tx: Tx, title: string, link: string, onceADay = true) {
  if (onceADay) {
    const [had] = await tx.select({ id: s.notification.id }).from(s.notification).where(and(eq(s.notification.kind, "automation"), eq(s.notification.link, link), eq(s.notification.title, title), gte(s.notification.createdAt, sql`now() - interval '1 day'`))).limit(1);
    if (had) return;
  }
  const people = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.role, "admin"), eq(s.user.active, true)));
  if (people.length) await tx.insert(s.notification).values(people.map((p) => ({ userId: p.id, kind: "automation", title, link })));
}

/** Opens one run. Null when it was already started for the same cause, or the flow's re-entry rule says no. */
export async function startRun(tx: Tx, flow: Pick<FlowRow, "id" | "name" | "versionId">, def: FlowDef, v: StartInput): Promise<string | null> {
  const contactId = v.refs.contactId ?? null;
  if (contactId && def.options.reentry !== "always") {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${flow.id}:${contactId}`}))`);
    const [had] = await tx
      .select({ id: s.flowRun.id })
      .from(s.flowRun)
      .where(and(eq(s.flowRun.flowId, flow.id), eq(s.flowRun.contactId, contactId), def.options.reentry === "once" ? sql`${s.flowRun.status} <> 'skipped'` : inArray(s.flowRun.status, ["queued", "waiting"])))
      .limit(1);
    if (had) return null;
  }
  if (v.by === "event" && contactId) {
    const [{ n }] = await tx.select({ n: count() }).from(s.flowRun).where(and(eq(s.flowRun.flowId, flow.id), eq(s.flowRun.contactId, contactId), gte(s.flowRun.createdAt, new Date(v.now.getTime() - 3600e3))));
    if (n >= LOOP_RUNS) {
      await tx.update(s.flow).set({ active: false, pausedReason: "loop", updatedAt: new Date() }).where(eq(s.flow.id, flow.id));
      await tx.insert(s.auditLog).values({ actorUserId: null, entity: "flow", entityId: flow.id, action: "stopped_by_system", data: { reason: "loop", contactId } });
      await alertAdmins(tx, `أُوقف المسار «${flow.name}» تلقائياً: تكرار غير معتاد`, `/settings/flows/${flow.id}`);
      return null;
    }
  }
  const [r] = await tx
    .insert(s.flowRun)
    .values({ flowId: flow.id, versionId: flow.versionId!, contactId, startedBy: v.by, dedupeKey: v.key, refs: v.refs, depth: v.depth ?? 0, cursor: (v.checked ? [0] : []) as FlowCursor, wakeAt: v.now })
    .onConflictDoNothing()
    .returning({ id: s.flowRun.id });
  if (!r) return null;
  await tx.update(s.flow).set({ runs: sql`${s.flow.runs} + 1`, lastRunAt: v.now }).where(eq(s.flow.id, flow.id));
  return r.id;
}

const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
export const refsOf = (p: Record<string, unknown>): FlowRefs => ({ contactId: text(p.contactId), workItemId: text(p.workItemId), docId: text(p.docId), paymentId: text(p.paymentId), conversationId: text(p.conversationId), event: p });

/** Every program event passes here once (from the automation worker). */
export async function onFlowEvent(tx: Tx, companyId: string, event: string, payload: Record<string, unknown>, jobId: string, now: Date) {
  // Goals first: a paid invoice stops its reminders before anything else happens.
  const contactId = text(payload.contactId);
  if (contactId) {
    const docId = text(payload.docId) ?? null;
    const ended = (
      await tx.execute<{ id: string }>(sql`
        UPDATE flow_run r SET status = 'cancelled', finished_at = now()
        FROM flow_version v
        WHERE v.id = r.version_id AND r.status IN ('queued', 'waiting') AND r.contact_id = ${contactId}
          AND v.definition #> '{options,stopOn}' ? ${event}
          AND (${docId}::text IS NULL OR r.refs->>'docId' IS NULL OR r.refs->>'docId' = ${docId})
        RETURNING r.id`)
    ).rows;
    if (ended.length) await tx.insert(s.flowStepLog).values(ended.map((r) => ({ runId: r.id, stepId: "", type: "stop", status: "done", note: "stop_on", data: { event } })));
  }
  const depth = Number(payload.depth) || 0;
  if (depth > MAX_DEPTH) return 0;
  const flows = await tx
    .select({ f: s.flow, def: s.flowVersion.definition })
    .from(s.flow)
    .innerJoin(s.flowVersion, eq(s.flowVersion.id, s.flow.versionId))
    .where(and(eq(s.flow.active, true), eq(s.flow.triggerKind, "event"), eq(s.flow.triggerEvent, event)));
  if (!flows.length || (await getFlowSettings(tx)).paused || !(await flowsAllowed(tx, companyId))) return 0;
  const refs = refsOf(payload);
  const ctx = await loadFlowCtx(tx, companyId, refs, {}, { depth, now, baseUrl: process.env.BETTER_AUTH_URL ?? "" });
  // Card events don't always carry the workflow; a card always brings its customer.
  const seen: Record<string, unknown> = { ...payload, typeKey: payload.typeKey ?? ctx.base.item?.typeKey };
  refs.contactId ??= ctx.base.contact?.id ?? ctx.doc?.contactId ?? undefined;
  let started = 0;
  for (const { f, def } of flows) {
    const filter = (def.trigger as Extract<FlowTrigger, { kind: "event" }>).filter ?? {};
    if (!Object.entries(filter).every(([k, v]) => !v || String(seen[k] ?? "") === v)) continue;
    if (!passes(ctx, def.match, def.conditions)) continue;
    if (await startRun(tx, f, def, { refs, key: `event:${jobId}`, by: "event", depth, now, checked: true })) started++;
  }
  return started;
}

/* ------------------------------------------------------------------ time */
type Target = { key: string; refs: FlowRefs };

async function audienceOf(tx: Tx, companyId: string, t: Extract<FlowTrigger, { kind: "schedule" }>): Promise<Target[]> {
  const a = t.audience;
  const lim = MAX_AUDIENCE + 1;
  if (a.kind === "none") return [{ key: "all", refs: {} }];
  if (a.kind === "cards")
    return (
      await tx
        .select({ id: s.workItem.id, contactId: s.workItem.contactId })
        .from(s.workItem)
        .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
        .where(and(eq(s.workItemType.key, a.typeKey), eq(s.workItem.status, "open"), sql`${s.workItem.archivedAt} IS NULL`, a.stage ? eq(s.workItem.stage, a.stage) : undefined))
        .limit(lim)
    ).map((w) => ({ key: w.id, refs: { workItemId: w.id, contactId: w.contactId ?? undefined } }));
  let q: ReturnType<typeof contactQueryFrom>;
  if (a.kind === "list") {
    const [l] = await tx.select({ query: s.contactList.query }).from(s.contactList).where(eq(s.contactList.id, a.listId));
    if (!l) throw new Error("the smart list was deleted");
    q = contactQueryFrom(l.query);
  } else {
    const [tag] = await tx.select({ id: s.tag.id }).from(s.tag).where(eq(s.tag.name, a.tag));
    if (!tag) return [];
    q = contactQueryFrom(`tag=${tag.id}`);
  }
  return (await tx.select({ id: s.contact.id }).from(s.contact).where(contactWhere({ kind: "system", companyId }, q)).limit(lim)).map((c) => ({ key: c.id, refs: { contactId: c.id } }));
}

/** Who has their date (plus the offset) on this day. */
async function dueOn(tx: Tx, t: Extract<FlowTrigger, { kind: "date" }>, day: string): Promise<Target[]> {
  const base = addDays(day, -t.offsetDays);
  const lim = MAX_AUDIENCE + 1;
  if (t.source === "invoice_due" || t.source === "quote_valid") {
    const inv = t.source === "invoice_due";
    const rows = await tx
      .select({ id: s.finDoc.id, contactId: s.finDoc.contactId, workItemId: s.finDoc.workItemId })
      .from(s.finDoc)
      .where(and(eq(s.finDoc.kind, inv ? "invoice" : "quote"), inArray(s.finDoc.status, inv ? ["issued", "partially_paid"] : ["sent"]), eq(inv ? s.finDoc.dueDate : s.finDoc.validUntil, base)))
      .limit(lim);
    return rows.map((d) => ({ key: d.id, refs: { docId: d.id, contactId: d.contactId ?? undefined, workItemId: d.workItemId ?? undefined } }));
  }
  const col = t.source === "contact_field" ? sql`${s.contact.custom} ->> ${t.field}` : sql`${s.workItem.data} ->> ${t.field}`;
  const [y, m, d] = base.split("-").map(Number);
  const last = dayOf(y, m, 31) === base; // the 31st falls on the month's last day
  const dom = sql`substr(${col}, 9, 2)::int`;
  const sameDay = last ? sql`${dom} >= ${d}` : sql`${dom} = ${d}`;
  // CASE keeps the casts away from values that are not dates.
  const match =
    t.repeat === "none"
      ? sql`left(${col}, 10) = ${base}`
      : sql`CASE WHEN ${col} ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN left(${col}, 10) <= ${base} AND ${sameDay} ${t.repeat === "yearly" ? sql`AND substr(${col}, 6, 2)::int = ${m}` : sql``} ELSE false END`;
  if (t.source === "contact_field") {
    const rows = await tx.select({ id: s.contact.id }).from(s.contact).where(and(eq(s.contact.isGroup, false), sql`${s.contact.archivedAt} IS NULL`, match)).limit(lim);
    return rows.map((c) => ({ key: c.id, refs: { contactId: c.id } }));
  }
  const rows = await tx
    .select({ id: s.workItem.id, contactId: s.workItem.contactId })
    .from(s.workItem)
    .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
    .where(and(eq(s.workItemType.key, t.typeKey ?? ""), eq(s.workItem.status, "open"), sql`${s.workItem.archivedAt} IS NULL`, match))
    .limit(lim);
  return rows.map((w) => ({ key: w.id, refs: { workItemId: w.id, contactId: w.contactId ?? undefined } }));
}

/** Worker step: starts every timed flow whose time has come. A time missed while the server was down runs once, late. */
export async function runSchedules(companyId: string, db?: Db, now = new Date()) {
  const due = await withSystem(
    companyId,
    async (tx) => {
      const rows = await tx.select({ id: s.flow.id }).from(s.flow).where(and(eq(s.flow.active, true), isNotNull(s.flow.nextRunAt), lte(s.flow.nextRunAt, now)));
      return rows.length && !(await getFlowSettings(tx)).paused && (await flowsAllowed(tx, companyId)) ? rows : [];
    },
    db,
  );
  let started = 0;
  for (const { id } of due) {
    try {
      started += await withSystem(
        companyId,
        async (tx) => {
          const [f] = await tx.select().from(s.flow).where(and(eq(s.flow.id, id), eq(s.flow.active, true), lte(s.flow.nextRunAt, now))).for("update", { skipLocked: true });
          if (!f?.versionId || !f.nextRunAt) return 0;
          const [v] = await tx.select({ def: s.flowVersion.definition }).from(s.flowVersion).where(eq(s.flowVersion.id, f.versionId));
          const t = v.def.trigger;
          const tz = (await getCompanySettings(tx)).region.timeZone;
          const today = localDay(tz, now);
          const targets: (Target & { slot: string })[] = [];
          if (t.kind === "schedule") for (const x of await audienceOf(tx, companyId, t)) targets.push({ ...x, slot: localDay(tz, f.nextRunAt) });
          if (t.kind === "date") {
            const missed = f.slotDay ? Math.min(31, dayDiff(f.slotDay, today)) : 1;
            for (let i = missed - 1; i >= 0; i--) for (const x of await dueOn(tx, t, addDays(today, -i))) targets.push({ ...x, slot: addDays(today, -i) });
          }
          let n = 0;
          if (targets.length > MAX_AUDIENCE) await alertAdmins(tx, `لم يبدأ المسار «${f.name}»: أكثر من ${MAX_AUDIENCE} عميل دفعة واحدة. استخدم الحملات`, `/settings/flows/${f.id}`);
          else for (const x of targets) if (await startRun(tx, f, v.def, { refs: x.refs, key: `${t.kind}:${x.slot}:${x.key}`, by: t.kind === "date" ? "date" : "schedule", now })) n++;
          const next = nextFire(t, tz, now);
          await tx.update(s.flow).set({ nextRunAt: next, slotDay: t.kind === "date" ? today : null, ...(next ? {} : { active: false, pausedReason: "finished" }) }).where(eq(s.flow.id, id));
          return n;
        },
        db,
      );
    } catch (e) {
      // One broken flow never holds back the others; it is tried again in ten minutes.
      console.error(`flow schedule ${id} failed`, e instanceof Error ? e.message : e);
      await withSystem(
        companyId,
        async (tx) => {
          const [f] = await tx.update(s.flow).set({ nextRunAt: new Date(now.getTime() + 600e3) }).where(eq(s.flow.id, id)).returning({ name: s.flow.name });
          if (f) await alertAdmins(tx, `تعذّر تشغيل المسار المجدول «${f.name}»`, `/settings/flows/${id}`);
        },
        db,
      );
    }
  }
  return started;
}
