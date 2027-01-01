/** Public API v1: automations (flows), their runs, and the finance steps that had no endpoint yet. */
import type { Tx } from "@/db/client";
import type * as s from "@/db/schema";
import * as flows from "@/lib/flows/service";
import { ISSUE_TEXT } from "@/lib/flows/define";
import { ACTIONS, DATE_SOURCES, EVENTS, NOTES_TEXT, OPS, VARS, type ActionDef, type EventDef } from "@/lib/flows/registry";
import type { FlowIssue } from "@/lib/flows/types";
import { contactFieldDefs } from "@/lib/contacts/fields-admin";
import { ApiError, findContact, getCard } from "./api";
import { financeDoc } from "./api-more";

const sys = (companyId: string) => ({ kind: "system" as const, companyId });
const issueOut = (i: FlowIssue) => ({ step_id: i.stepId ?? null, code: i.code, field: i.field ?? null, message: ISSUE_TEXT[i.code]?.en ?? i.code });

async function run<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if (e instanceof flows.FlowError) {
      const what = e.issues.map((i) => `${i.stepId ? `${i.stepId}: ` : ""}${ISSUE_TEXT[i.code]?.en ?? i.code}${i.field ? ` (${i.field})` : ""}`).join("; ");
      throw new ApiError(/not found$/.test(e.message) ? 404 : 422, /not found$/.test(e.message) ? "not_found" : "invalid", what ? `${e.message}: ${what}` : e.message);
    }
    throw e;
  }
}

type Row = Awaited<ReturnType<typeof flows.listFlows>>[number];
const flowOut = (f: Row) => ({ id: f.id, name: f.name, active: f.active, version: f.version, trigger: f.triggerKind, event: f.triggerEvent, next_run_at: f.nextRunAt, runs: f.runs, last_run_at: f.lastRunAt, in_progress: f.going, failed: f.failed, paused_reason: f.pausedReason });

export const listAutomations = (companyId: string) => run(async () => ({ items: (await flows.listFlows(sys(companyId))).map(flowOut) }));

export const getAutomation = (companyId: string, id: string) =>
  run(async () => {
    const r = await flows.getFlow(sys(companyId), id);
    return { id: r.flow.id, name: r.flow.name, active: r.flow.active, version: r.published?.version ?? null, published: r.published?.definition ?? null, draft: r.flow.draft, has_unpublished_changes: r.changed, in_progress: r.going, issues: r.issues.map(issueOut) };
  });

export const createAutomation = (companyId: string, b: Record<string, unknown>) =>
  run(async () => {
    const id = await flows.createFlow(sys(companyId), typeof b.name === "string" ? b.name : "", b.definition);
    return getAutomation(companyId, id);
  });
export const patchAutomation = (companyId: string, id: string, b: Record<string, unknown>) =>
  run(async () => {
    await flows.saveFlowDraft(sys(companyId), id, { name: typeof b.name === "string" ? b.name : undefined, def: b.definition });
    return getAutomation(companyId, id);
  });
export const validateAutomation = (companyId: string, id: string, b: Record<string, unknown>) =>
  run(async () => {
    const def = b.definition ?? (await flows.getFlow(sys(companyId), id)).flow.draft;
    const issues = await flows.checkFlow(sys(companyId), def);
    return { valid: !issues.length, issues: issues.map(issueOut) };
  });
export const publishAutomation = (companyId: string, id: string) => run(async () => ({ id, version: await flows.publishFlow(sys(companyId), id), active: true }));
export const switchAutomation = (companyId: string, id: string, active: boolean) => run(async () => (await flows.setFlowActive(sys(companyId), id, active), { id, active }));
export const automationVersions = (companyId: string, id: string) => run(async () => ({ items: (await flows.flowVersions(sys(companyId), id)).map((v) => ({ version: v.version, published_at: v.publishedAt, published_by: v.by })) }));

export const startAutomation = (tx: Tx, companyId: string, id: string, b: Record<string, unknown>, idempotencyKey: string | null) =>
  run(async () => {
    const card = b.card_ref !== undefined ? (await getCard(tx, String(b.card_ref))).w : null;
    const contactId = b.contact_id !== undefined || b.phone !== undefined ? (await findContact(tx, b)).id : (card?.contactId ?? undefined);
    const r = await flows.runFlowNow(sys(companyId), id, { contactId, workItemId: card?.id, docId: typeof b.document_id === "string" ? b.document_id : undefined }, idempotencyKey ?? undefined, "api");
    return { run_id: r.runId, started: r.started };
  });

const stepOut = (l: typeof s.flowStepLog.$inferSelect) => ({ step_id: l.stepId || null, type: l.type, status: l.status, note: l.note ? (NOTES_TEXT[l.note]?.en ?? l.note) : null, data: l.data, at: l.at });
export const listAutomationRuns = (companyId: string, u: URL) =>
  run(async () => {
    const g = (k: string) => u.searchParams.get(k) || undefined;
    const rows = await flows.listRuns(sys(companyId), { flowId: g("automation_id"), contactId: g("contact_id"), status: g("status"), limit: Number(g("limit")) || 25, offset: Number(g("offset")) || 0 });
    return { items: rows.map((r) => ({ id: r.id, automation_id: r.flowId, version: r.version, status: r.status, started_by: r.startedBy, contact_id: r.contactId, error: r.error, resumes_at: r.status === "waiting" ? r.wakeAt : null, created_at: r.createdAt, finished_at: r.finishedAt })) };
  });
export const getAutomationRun = (companyId: string, id: string) =>
  run(async () => {
    const r = await flows.getRun(sys(companyId), id);
    return { id: r.run.id, automation_id: r.run.flowId, version: r.version, status: r.run.status, contact_id: r.run.contactId, error: r.run.error, resumes_at: r.run.status === "waiting" ? r.run.wakeAt : null, created_at: r.run.createdAt, finished_at: r.run.finishedAt, steps: r.steps.map(stepOut) };
  });
export const cancelAutomationRun = (companyId: string, id: string) => run(async () => (await flows.cancelRun(sys(companyId), id), { id, status: "cancelled" }));
export const retryAutomationRun = (companyId: string, id: string) => run(async () => (await flows.retryRun(sys(companyId), id), { id, status: "queued" }));

/** Everything a flow can use in this company, read from the registry. */
export async function automationRegistry(tx: Tx) {
  const L = (x: { ar: string; en: string }) => ({ ar: x.ar, en: x.en });
  return {
    events: (Object.entries(EVENTS) as [string, EventDef][]).map(([key, e]) => ({ key, name: L(e), description: e.desc, provides: e.refs, filters: (e.filters ?? []).map((f) => f.key), feature: e.feature })),
    date_starts: Object.entries(DATE_SOURCES).map(([key, d]) => ({ key, name: L(d), provides: d.refs })),
    actions: (Object.entries(ACTIONS) as [string, ActionDef][]).map(([key, a]) => ({ key, name: L(a), description: a.desc, needs: a.needs ?? null, provides: a.gives ?? null, posts_to_books: !!a.money, inputs: a.inputs.map((i) => ({ key: i.key, type: i.kind, required: !!i.required, name: L(i), options: i.options?.map((o) => o.value) })), outputs: (a.outputs ?? []).map((o) => o.key), api: a.api })),
    variables: [...VARS.map((v) => ({ key: v.key, type: v.kind, name: L(v), needs: v.ref ?? null })), ...(await contactFieldDefs(tx)).map((f) => ({ key: `contact.field.${f.key}`, type: f.type, name: { ar: f.labelAr, en: f.labelEn }, needs: "contact" }))],
    operators: [...OPS.map((o) => ({ key: o.op, name: L(o), for: o.kinds as string[] })), { key: "has_tag", name: { ar: "لديه وسم", en: "has tag" }, for: ["tag"] }, { key: "no_tag", name: { ar: "ليس لديه وسم", en: "doesn't have tag" }, for: ["tag"] }],
  };
}

/* ---------------------------------------------------------------- finance: the same steps from outside */
const base = () => process.env.BETTER_AUTH_URL ?? "";
async function finance<T>(f: (m: typeof import("@/lib/finance/service")) => Promise<T>): Promise<T> {
  const m = await import("@/lib/finance/service");
  try {
    return await f(m);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    const msg = e instanceof Error ? e.message : "invalid";
    throw new ApiError(msg === "not found" ? 404 : 422, msg === "not found" ? "not_found" : "invalid", msg);
  }
}
export const quoteToInvoiceApi = (companyId: string, id: string) => finance(async (m) => financeDoc(companyId, await m.quoteToInvoice(sys(companyId), id)));
export const sendDocApi = (companyId: string, id: string, b: Record<string, unknown>) =>
  finance(async (m) => {
    // A reminder, or email: said in the request, which is the company's own consent to send it.
    if (b.kind === "reminder" || b.channel === "email") {
      const { sendDoc, sendDraft } = await import("@/lib/finance/sending");
      const kind = b.kind === "reminder" ? ("reminder" as const) : ("document" as const);
      const d = await sendDraft(sys(companyId), id);
      const r = await sendDoc(sys(companyId), id, { kind, channel: b.channel === "email" ? "email" : "whatsapp", text: typeof b.text === "string" ? b.text : d[kind], email: typeof b.email === "string" ? b.email : d.email, approved: true }, base());
      return { message_id: null, scheduled_at: r.at };
    }
    const r = await m.sendDocWhatsApp(sys(companyId), id, base(), typeof b.text === "string" ? b.text.slice(0, 1000) : undefined);
    return { message_id: r.messageId, scheduled_at: r.scheduledAt };
  });
export const deliveryApi = (companyId: string, id: string, b: Record<string, unknown>) =>
  finance(async (m) => {
    const left = (await m.deliveryStatus(sys(companyId), id)).lines.map((l) => ({ lineId: l.lineId, qty: l.ordered - l.delivered })).filter((l) => l.qty > 0);
    return financeDoc(companyId, (await m.createDelivery(sys(companyId), id, { lines: left, notes: typeof b.notes === "string" ? b.notes.slice(0, 2000) : undefined })).id);
  });
export const sendReceiptApi = (companyId: string, id: string) =>
  finance(async (m) => {
    const r = await m.sendReceiptWhatsApp(sys(companyId), id, base());
    return { message_id: r.messageId, scheduled_at: r.scheduledAt };
  });
