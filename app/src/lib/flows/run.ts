/**
 * The runner: one step at a time, each in its own transaction together with its log line and the
 * run's new place. A crash repeats nothing: either the step, its log and the place are all saved,
 * or none is.
 */
import { and, asc, eq, inArray, lt, lte, or, sql } from "drizzle-orm";
import { insideStep, withSystem, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { FinanceError } from "@/lib/finance/service";
import { featuresOf } from "@/lib/platform/rollout";
import { companyHas } from "@/lib/permissions/features";
import { EXECUTORS, StepError, type StepResult } from "./actions";
import { loadFlowCtx, passes } from "./context";
import { after, settle, stepAt } from "./define";
import { actionDef, partOf } from "./registry";
import { alertAdmins, flowsAllowed, getFlowSettings, runSchedules } from "./start";
import type { FlowCursor } from "./types";

const RETRY_MIN = [1, 5];
const STEPS_PER_TICK = 100;
/** A run stopped by its flow being switched off waits; a one-time flow that finished its schedule still completes its runs. */
const flowLive = or(eq(s.flow.active, true), eq(s.flow.pausedReason, "finished"));

export type RunnerOptions = { now?: () => Date; random?: () => number; baseUrl?: string };

const finish = (tx: Tx, id: string, status: string, error: string | null = null) => tx.update(s.flowRun).set({ status, error, finishedAt: new Date() }).where(eq(s.flowRun.id, id));

/** Runs the next step. True when there may be another one to run right away. */
async function advance(tx: Tx, companyId: string, runId: string, o: Required<RunnerOptions>, dailyCap: number): Promise<boolean> {
  const now = o.now();
  const [row] = await tx
    .select({ r: s.flowRun, def: s.flowVersion.definition, flowId: s.flow.id, flowName: s.flow.name })
    .from(s.flowRun)
    .innerJoin(s.flow, eq(s.flow.id, s.flowRun.flowId))
    .innerJoin(s.flowVersion, eq(s.flowVersion.id, s.flowRun.versionId))
    .where(and(eq(s.flowRun.id, runId), inArray(s.flowRun.status, ["queued", "waiting"]), lte(s.flowRun.wakeAt, now), flowLive))
    .for("update", { of: s.flowRun, skipLocked: true });
  if (!row) return false;
  const { r, def } = row;
  const ctx = await loadFlowCtx(tx, companyId, r.refs, r.outputs, { depth: r.depth, now, baseUrl: o.baseUrl });

  // Timed runs check the entry conditions when they start, with the customer's data of that moment.
  if (!r.cursor.length) {
    if (!passes(ctx, def.match, def.conditions)) {
      await tx.insert(s.flowStepLog).values({ runId, stepId: "", type: "start", status: "skipped", note: "conditions" });
      await finish(tx, runId, "skipped");
      return false;
    }
    await tx.update(s.flowRun).set({ cursor: [0] }).where(eq(s.flowRun.id, runId));
    return true;
  }

  const at = settle(def, r.cursor);
  const step = at && stepAt(def, at);
  if (!at || !step) {
    await finish(tx, runId, "done");
    return false;
  }
  const a = actionDef(step.type)!;
  let res: StepResult;
  try {
    const has = await featuresOf(tx, companyId);
    if ((a.feature && !companyHas(has, a.feature)) || (partOf(step.type) && !companyHas(has, partOf(step.type)!))) res = { status: "skipped", note: "not_in_plan" };
    else if (a.money && !def.options.allowFinance) res = { status: "skipped", note: "finance_off" };
    else res = await tx.transaction((sp) => insideStep(sp, companyId, r.depth + 1, () => EXECUTORS[step.type]({ tx: sp, ctx, step, dailyCap, random: o.random })));
  } catch (e) {
    const message = (e instanceof Error ? e.message : String(e)).slice(0, 500);
    const permanent = e instanceof FinanceError || e instanceof StepError;
    if (!permanent && r.attempts < RETRY_MIN.length) {
      await tx.update(s.flowRun).set({ attempts: r.attempts + 1, error: message, wakeAt: new Date(now.getTime() + RETRY_MIN[r.attempts] * 60e3) }).where(eq(s.flowRun.id, runId));
      return false;
    }
    await tx.insert(s.flowStepLog).values({ runId, stepId: step.id, type: step.type, status: "failed", data: { error: message } });
    if (step.onError === "continue") {
      await go(tx, runId, after(def, at), { attempts: 0, error: null });
      return true;
    }
    await tx.update(s.flowRun).set({ cursor: at }).where(eq(s.flowRun.id, runId));
    await finish(tx, runId, "failed", message);
    await alertAdmins(tx, `توقف تشغيل في المسار «${row.flowName}» بسبب خطأ`, `/settings/flows/${row.flowId}`);
    return false;
  }

  await tx.insert(s.flowStepLog).values({ runId, stepId: step.id, type: step.type, status: res.status, note: res.note, data: { ...res.data, ...(res.waitUntil ? { until: res.waitUntil.toISOString() } : {}) } });
  const refs = { ...r.refs, ...res.refs };
  const outputs = res.outputs ? { ...r.outputs, [step.id]: res.outputs } : r.outputs;
  const next = res.stop ? null : res.branch ? settle(def, [...at, res.branch, 0]) : after(def, at);
  await go(tx, runId, next, { refs, outputs, attempts: 0, error: null, ...(res.waitUntil ? { status: "waiting", wakeAt: res.waitUntil } : {}) });
  return !!next && !res.waitUntil;
}

async function go(tx: Tx, runId: string, next: FlowCursor | null, set: Partial<typeof s.flowRun.$inferInsert>) {
  await tx.update(s.flowRun).set({ status: "queued", ...set, ...(next ? { cursor: next } : { status: "done", finishedAt: new Date() }) }).where(eq(s.flowRun.id, runId));
}

/** Worker step for one company: starts timed flows, then moves every run that is due. */
export async function processFlows(companyId: string, db?: Db, options: RunnerOptions = {}) {
  const o: Required<RunnerOptions> = { now: options.now ?? (() => new Date()), random: options.random ?? Math.random, baseUrl: options.baseUrl ?? process.env.BETTER_AUTH_URL ?? "" };
  await runSchedules(companyId, db, o.now());
  const due = await withSystem(
    companyId,
    async (tx) => {
      const rows = await tx
        .select({ id: s.flowRun.id })
        .from(s.flowRun)
        .innerJoin(s.flow, eq(s.flow.id, s.flowRun.flowId))
        .where(and(inArray(s.flowRun.status, ["queued", "waiting"]), lte(s.flowRun.wakeAt, o.now()), flowLive))
        .orderBy(asc(s.flowRun.wakeAt), asc(s.flowRun.createdAt))
        .limit(200);
      if (!rows.length) return null;
      const set = await getFlowSettings(tx);
      return set.paused || !(await flowsAllowed(tx, companyId)) ? null : { rows, cap: set.dailyCap };
    },
    db,
  );
  if (!due) return 0;
  // A fair turn: one company never holds the worker for long; the rest goes on in the next tick.
  const until = Date.now() + 10_000;
  let steps = 0;
  for (const { id } of due.rows) {
    try {
      for (let i = 0; i < STEPS_PER_TICK && (await withSystem(companyId, (tx) => advance(tx, companyId, id, o, due.cap), db)); i++) steps++;
      steps++;
    } catch (e) {
      console.error(`flow run ${id} failed`, e instanceof Error ? e.message : e);
    }
    if (Date.now() > until) break;
  }
  return steps;
}

/** Nightly: finished runs are kept 30 days in detail; the flow keeps its count. */
export async function pruneRuns(companyId: string, db?: Db) {
  return withSystem(companyId, async (tx) => (await tx.delete(s.flowRun).where(and(inArray(s.flowRun.status, ["done", "skipped", "failed", "cancelled"]), lt(s.flowRun.finishedAt, sql`now() - interval '30 days'`), sql`NOT EXISTS (SELECT 1 FROM flow f JOIN flow_version v ON v.id = f.version_id WHERE f.id = ${s.flowRun.flowId} AND v.definition #>> '{options,reentry}' = 'once')`)).returning({ id: s.flowRun.id })).length, db);
}
