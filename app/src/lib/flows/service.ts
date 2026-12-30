/** Managing flows: drafts, publishing versions, switching on and off, the run log. Used by the screens and the public API. */
import { QR_TYPES } from "@/lib/channels";
import { and, count, desc, eq, inArray, max, ne, sql } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { companyHas } from "@/lib/permissions/features";
import { featuresOf } from "@/lib/platform/rollout";
import { getCompanySettings } from "@/lib/settings/company";
import { cleanDef, issuesOf } from "./define";
import { actionDef, partOf } from "./registry";
import { refsOf, startRun, saveFlowSettings, getFlowSettings, type FlowSettings } from "./start";
import { nextFire } from "./time";
import { EMPTY_FLOW, walkSteps, type FlowDef, type FlowIssue } from "./types";

export class FlowError extends Error {
  constructor(message: string, public issues: FlowIssue[] = []) {
    super(message);
  }
}
const uid = (a: Actor) => (a.kind === "user" ? a.userId : null);
const audit = (tx: Tx, a: Actor, id: string, action: string, data: Record<string, unknown> = {}) => tx.insert(s.auditLog).values({ actorUserId: uid(a), entity: "flow", entityId: id, action, data });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function load(tx: Tx, id: string, lock = false) {
  const q = tx.select().from(s.flow).where(eq(s.flow.id, UUID.test(id) ? id : "00000000-0000-0000-0000-000000000000"));
  const [f] = lock ? await q.for("update") : await q;
  if (!f) throw new FlowError("flow not found");
  return f;
}

/** The checks of define.ts plus: do the chosen template, workflow, list, people… still exist in this company? */
async function check(tx: Tx, companyId: string, def: FlowDef): Promise<FlowIssue[]> {
  const tz = (await getCompanySettings(tx)).region.timeZone;
  const out = issuesOf(def, new Date(), tz);
  const has = await featuresOf(tx, companyId);
  if ((def.trigger.kind === "schedule" || def.trigger.kind === "date") && !companyHas(has, "flows_time")) out.push({ code: "not_in_plan" });
  for (const st of walkSteps(def.steps)) {
    const part = partOf(st.type);
    if (part && !companyHas(has, part)) out.push({ stepId: st.id, code: "not_in_plan" });
  }
  const want: Record<string, { value: string; stepId?: string; field?: string }[]> = {};
  const add = (k: string, value: unknown, stepId?: string, field?: string) => {
    if (typeof value === "string" && value) (want[k] ??= []).push({ value, stepId, field });
  };
  const t = def.trigger;
  if (t.kind === "schedule" && t.audience.kind === "list") add("list", t.audience.listId);
  if (t.kind === "schedule" && t.audience.kind === "cards") add("type", t.audience.typeKey);
  if (t.kind === "date") add("type", t.typeKey);
  for (const st of walkSteps(def.steps))
    for (const i of actionDef(st.type)!.inputs) {
      const v = st.with[i.key];
      if (i.kind === "template" || i.kind === "type") add(i.kind, v, st.id, i.key);
      if (i.kind === "sender" && !["chat", "owner"].includes(String(v))) add("number", v, st.id, i.key);
      if (i.kind === "expense_account" || i.kind === "money_account") add("account", v, st.id, i.key);
      if (i.kind === "person" && !["owner", "item_assignee", "default"].includes(String(v))) add("user", v, st.id, i.key);
      if (i.kind === "people") for (const p of Array.isArray(v) ? v : []) if (!["owner", "item_assignee", "managers", "rating_alert", "intake_alert"].includes(String(p))) add("user", p, st.id, i.key);
      if (i.kind === "lines") for (const l of Array.isArray(v) ? v : []) add("item", (l as { itemId?: string }).itemId, st.id, i.key);
    }
  const ids = {
    list: async () => (await tx.select({ id: s.contactList.id }).from(s.contactList)).map((x) => x.id),
    type: async () => (await tx.select({ id: s.workItemType.key }).from(s.workItemType)).map((x) => x.id),
    template: async () => (await tx.select({ id: s.messageTemplate.id }).from(s.messageTemplate)).map((x) => x.id),
    number: async () => (await tx.select({ id: s.whatsappNumber.id }).from(s.whatsappNumber).where(and(ne(s.whatsappNumber.status, "archive"), inArray(s.whatsappNumber.type, [...QR_TYPES])))).map((x) => x.id),
    account: async () => (await tx.select({ id: s.finAccount.id }).from(s.finAccount)).map((x) => x.id),
    item: async () => (await tx.select({ id: s.finItem.id }).from(s.finItem)).map((x) => x.id),
    user: async () => (await tx.select({ id: s.user.id }).from(s.user).where(eq(s.user.active, true))).map((x) => x.id),
  } as Record<string, () => Promise<string[]>>;
  for (const [k, refs] of Object.entries(want)) {
    const have = new Set(await ids[k]());
    for (const r of refs) if (!have.has(r.value)) out.push({ stepId: r.stepId, code: "missing", field: r.field });
  }
  return out;
}

export async function listFlows(actor: Actor) {
  return withActor(actor, async (tx) => {
    const rows = await tx.select({ f: s.flow, version: s.flowVersion.version }).from(s.flow).leftJoin(s.flowVersion, eq(s.flowVersion.id, s.flow.versionId)).orderBy(desc(s.flow.createdAt));
    const now = await tx.select({ flowId: s.flowRun.flowId, status: s.flowRun.status, n: count() }).from(s.flowRun).where(inArray(s.flowRun.status, ["queued", "waiting", "failed"])).groupBy(s.flowRun.flowId, s.flowRun.status);
    const n = (id: string, st: string[]) => now.filter((x) => x.flowId === id && st.includes(x.status)).reduce((a, x) => a + x.n, 0);
    return rows.map(({ f, version }) => ({ ...f, version, going: n(f.id, ["queued", "waiting"]), failed: n(f.id, ["failed"]) }));
  });
}

export async function getFlow(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const f = await load(tx, id);
    const [v] = f.versionId ? await tx.select().from(s.flowVersion).where(eq(s.flowVersion.id, f.versionId)) : [];
    const [{ going }] = await tx.select({ going: count() }).from(s.flowRun).where(and(eq(s.flowRun.flowId, id), inArray(s.flowRun.status, ["queued", "waiting"])));
    return { flow: f, published: v ?? null, changed: !v || JSON.stringify(cleanDef(v.definition)) !== JSON.stringify(cleanDef(f.draft)), going, issues: await check(tx, actor.companyId, cleanDef(f.draft)) };
  });
}

export async function createFlow(actor: Actor, name: string, def: unknown = EMPTY_FLOW) {
  if (!name.trim()) throw new FlowError("name required");
  return withActor(actor, async (tx) => {
    const [f] = await tx.insert(s.flow).values({ name: name.trim().slice(0, 120), draft: cleanDef(def), createdBy: uid(actor) }).returning({ id: s.flow.id });
    await audit(tx, actor, f.id, "created", { name });
    return f.id;
  });
}

/** Saves the draft. What is running keeps its published version until the next publish. */
export async function saveFlowDraft(actor: Actor, id: string, v: { name?: string; def?: unknown }) {
  return withActor(actor, async (tx) => {
    const f = await load(tx, id, true);
    const draft = v.def === undefined ? f.draft : cleanDef(v.def);
    if (v.name !== undefined && !v.name.trim()) throw new FlowError("name required");
    await tx.update(s.flow).set({ draft, name: v.name?.trim().slice(0, 120) ?? f.name, updatedAt: new Date() }).where(eq(s.flow.id, id));
    return check(tx, actor.companyId, draft);
  });
}

export async function checkFlow(actor: Actor, def: unknown) {
  return withActor(actor, (tx) => check(tx, actor.companyId, cleanDef(def)));
}

async function timing(tx: Tx, def: FlowDef) {
  const tz = (await getCompanySettings(tx)).region.timeZone;
  const next = nextFire(def.trigger, tz, new Date());
  if (def.trigger.kind === "schedule" && !next) throw new FlowError("that date has passed", [{ code: "past_date" }]);
  return { nextRunAt: next, slotDay: null, pausedReason: null };
}

/** Makes the draft the live version and switches the flow on. Runs already going finish on their own version. */
export async function publishFlow(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const f = await load(tx, id, true);
    const def = cleanDef(f.draft);
    const issues = await check(tx, actor.companyId, def);
    if (issues.length) throw new FlowError("the flow is not ready", issues);
    const [{ last }] = await tx.select({ last: max(s.flowVersion.version) }).from(s.flowVersion).where(eq(s.flowVersion.flowId, id));
    const [v] = await tx.insert(s.flowVersion).values({ flowId: id, version: (last ?? 0) + 1, definition: def, publishedBy: uid(actor) }).returning({ id: s.flowVersion.id, version: s.flowVersion.version });
    await tx.update(s.flow).set({ versionId: v.id, active: true, triggerKind: def.trigger.kind, triggerEvent: def.trigger.kind === "event" ? def.trigger.event : null, ...(await timing(tx, def)), updatedAt: new Date() }).where(eq(s.flow.id, id));
    await audit(tx, actor, id, "published", { name: f.name, version: v.version });
    return v.version;
  });
}

/** Switched off, waiting runs stay where they are and go on when it is switched on again. */
export async function setFlowActive(actor: Actor, id: string, active: boolean) {
  return withActor(actor, async (tx) => {
    const f = await load(tx, id, true);
    if (f.active === active) return;
    if (active) {
      const [v] = f.versionId ? await tx.select({ def: s.flowVersion.definition }).from(s.flowVersion).where(eq(s.flowVersion.id, f.versionId)) : [];
      if (!v) throw new FlowError("publish the flow first");
      await tx.update(s.flow).set({ active: true, ...(await timing(tx, v.def)), updatedAt: new Date() }).where(eq(s.flow.id, id));
    } else await tx.update(s.flow).set({ active: false, nextRunAt: null, pausedReason: null, updatedAt: new Date() }).where(eq(s.flow.id, id));
    await audit(tx, actor, id, active ? "enabled" : "disabled", { name: f.name });
  });
}

export async function flowVersions(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    await load(tx, id);
    return tx
      .select({ id: s.flowVersion.id, version: s.flowVersion.version, publishedAt: s.flowVersion.publishedAt, by: s.user.name })
      .from(s.flowVersion)
      .leftJoin(s.user, eq(s.user.id, s.flowVersion.publishedBy))
      .where(eq(s.flowVersion.flowId, id))
      .orderBy(desc(s.flowVersion.version));
  });
}

/** Puts an older version back as the draft; it goes live only when published. */
export async function restoreVersion(actor: Actor, id: string, version: number) {
  return withActor(actor, async (tx) => {
    const [v] = await tx.select({ def: s.flowVersion.definition }).from(s.flowVersion).where(and(eq(s.flowVersion.flowId, id), eq(s.flowVersion.version, version)));
    if (!v) throw new FlowError("version not found");
    await tx.update(s.flow).set({ draft: v.def, updatedAt: new Date() }).where(eq(s.flow.id, id));
    await audit(tx, actor, id, "version_restored", { version });
  });
}

export async function deleteFlow(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const f = await load(tx, id, true);
    await tx.delete(s.flow).where(eq(s.flow.id, id));
    await audit(tx, actor, id, "deleted", { name: f.name });
  });
}

/* ------------------------------------------------------------------ runs */
export type RunFilter = { flowId?: string; status?: string; contactId?: string; limit?: number; offset?: number };
export async function listRuns(actor: Actor, f: RunFilter = {}) {
  return withActor(actor, (tx) =>
    tx
      .select({ id: s.flowRun.id, flowId: s.flowRun.flowId, flowName: s.flow.name, version: s.flowVersion.version, status: s.flowRun.status, startedBy: s.flowRun.startedBy, contactId: s.flowRun.contactId, contactName: s.contact.name, contactPhone: s.contact.phone, error: s.flowRun.error, wakeAt: s.flowRun.wakeAt, createdAt: s.flowRun.createdAt, finishedAt: s.flowRun.finishedAt })
      .from(s.flowRun)
      .innerJoin(s.flow, eq(s.flow.id, s.flowRun.flowId))
      .innerJoin(s.flowVersion, eq(s.flowVersion.id, s.flowRun.versionId))
      .leftJoin(s.contact, eq(s.contact.id, s.flowRun.contactId))
      .where(
        and(
          f.flowId ? eq(s.flowRun.flowId, f.flowId) : undefined,
          f.contactId ? eq(s.flowRun.contactId, f.contactId) : undefined,
          f.status === "going" ? inArray(s.flowRun.status, ["queued", "waiting"]) : f.status ? eq(s.flowRun.status, f.status) : undefined,
        ),
      )
      .orderBy(desc(s.flowRun.createdAt))
      .limit(Math.min(100, Math.max(1, f.limit ?? 25)))
      .offset(Math.max(0, f.offset ?? 0)),
  );
}

export async function getRun(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const [r] = UUID.test(id)
      ? await tx.select({ run: s.flowRun, flowName: s.flow.name, version: s.flowVersion.version, def: s.flowVersion.definition, contactName: s.contact.name }).from(s.flowRun).innerJoin(s.flow, eq(s.flow.id, s.flowRun.flowId)).innerJoin(s.flowVersion, eq(s.flowVersion.id, s.flowRun.versionId)).leftJoin(s.contact, eq(s.contact.id, s.flowRun.contactId)).where(eq(s.flowRun.id, id))
      : [];
    if (!r) throw new FlowError("run not found");
    const steps = await tx.select().from(s.flowStepLog).where(eq(s.flowStepLog.runId, id)).orderBy(s.flowStepLog.at);
    return { ...r, steps };
  });
}

export async function cancelRun(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const [r] = UUID.test(id) ? await tx.update(s.flowRun).set({ status: "cancelled", finishedAt: new Date() }).where(and(eq(s.flowRun.id, id), inArray(s.flowRun.status, ["queued", "waiting"]))).returning({ flowId: s.flowRun.flowId }) : [];
    if (!r) throw new FlowError("only a run that is still going can be stopped");
    await audit(tx, actor, r.flowId, "run_cancelled", { runId: id });
  });
}

/** Stops everything this flow still has going. */
export async function cancelRuns(actor: Actor, flowId: string) {
  return withActor(actor, async (tx) => {
    const r = await tx.update(s.flowRun).set({ status: "cancelled", finishedAt: new Date() }).where(and(eq(s.flowRun.flowId, flowId), inArray(s.flowRun.status, ["queued", "waiting"]))).returning({ id: s.flowRun.id });
    if (r.length) await audit(tx, actor, flowId, "runs_cancelled", { n: r.length });
    return r.length;
  });
}

/** Tries again from the step that failed; what was already done is not repeated. */
export async function retryRun(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const [r] = UUID.test(id) ? await tx.update(s.flowRun).set({ status: "queued", attempts: 0, error: null, finishedAt: null, wakeAt: new Date() }).where(and(eq(s.flowRun.id, id), eq(s.flowRun.status, "failed"))).returning({ flowId: s.flowRun.flowId }) : [];
    if (!r) throw new FlowError("only a failed run can be tried again");
    await audit(tx, actor, r.flowId, "run_retried", { runId: id });
  });
}

/** Starts the published version for one customer (or card) now. */
export async function runFlowNow(actor: Actor, id: string, target: { contactId?: string; workItemId?: string; docId?: string }, key?: string, by: "manual" | "api" = "manual") {
  return withActor(actor, async (tx) => {
    const f = await load(tx, id);
    const [v] = f.versionId ? await tx.select({ def: s.flowVersion.definition }).from(s.flowVersion).where(eq(s.flowVersion.id, f.versionId)) : [];
    if (!v || !f.active) throw new FlowError("publish the flow and switch it on first");
    const refs = refsOf(target);
    const one = async (ref: string | undefined, q: (id: string) => Promise<{ contactId: string | null }[]>) => {
      if (!ref) return;
      const [r] = UUID.test(ref) ? await q(ref) : [];
      if (!r) throw new FlowError("customer, card or document not found");
      refs.contactId ??= r.contactId ?? undefined;
      if (r.contactId && refs.contactId !== r.contactId) throw new FlowError("the card or document belongs to another customer");
    };
    await one(target.workItemId, (x) => tx.select({ contactId: s.workItem.contactId }).from(s.workItem).where(eq(s.workItem.id, x)));
    await one(target.docId, (x) => tx.select({ contactId: s.finDoc.contactId }).from(s.finDoc).where(eq(s.finDoc.id, x)));
    await one(refs.contactId, (x) => tx.select({ contactId: s.contact.id }).from(s.contact).where(eq(s.contact.id, x)));
    delete refs.event;
    const dedupe = `${by}:${key?.slice(0, 200) || crypto.randomUUID()}`;
    const run = await startRun(tx, f, v.def, { refs, key: dedupe, by, now: new Date() });
    if (run) {
      await audit(tx, actor, id, "run_started", { runId: run, contactId: refs.contactId, by });
      return { runId: run, started: true };
    }
    const [had] = await tx.select({ id: s.flowRun.id }).from(s.flowRun).where(and(eq(s.flowRun.flowId, id), eq(s.flowRun.dedupeKey, dedupe)));
    if (had) return { runId: had.id, started: false };
    throw new FlowError("the flow's re-entry rule doesn't let this customer in again");
  });
}

export const flowSettings = (actor: Actor) => withActor(actor, getFlowSettings);
export async function updateFlowSettings(actor: Actor, v: Partial<FlowSettings>) {
  return withActor(actor, async (tx) => {
    const r = await saveFlowSettings(tx, v);
    await tx.insert(s.auditLog).values({ actorUserId: uid(actor), entity: "flow_settings", entityId: "flows", action: "updated", data: { ...r } });
    return r;
  });
}

/** What the builder offers to choose from. */
export async function flowChoices(actor: Actor) {
  return withActor(actor, async (tx) => ({
    lists: await tx.select({ id: s.contactList.id, name: s.contactList.name }).from(s.contactList).where(sql`${s.contactList.userId} IS NULL OR ${s.contactList.userId} = ${uid(actor) ?? ""}`).orderBy(s.contactList.position),
    items: await tx.select({ id: s.finItem.id, name: s.finItem.name, price: s.finItem.price }).from(s.finItem).where(eq(s.finItem.active, true)).orderBy(s.finItem.name),
    accounts: await tx.select({ id: s.finAccount.id, nameAr: s.finAccount.nameAr, nameEn: s.finAccount.nameEn, kind: s.finAccount.kind }).from(s.finAccount).where(eq(s.finAccount.active, true)).orderBy(s.finAccount.code),
  }));
}
