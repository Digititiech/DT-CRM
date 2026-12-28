/**
 * Outgoing events of the platform (a company was created, stopped, changed package…). They are read from the
 * platform log, so whatever is logged is sent, whoever did it: the console, the API or the worker.
 */
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { BACKOFF_MIN, sendSigned } from "@/lib/integrations/service";
import type { PlatformEvent } from "./reference";

const CURSOR = "platform_events";
const OF_ACTION: Record<string, PlatformEvent> = {
  created: "company.created", plan: "company.plan_changed", features: "company.features_changed", extras: "company.extras_changed", service: "company.service_changed",
  auto_suspended: "company.suspended", paused: "company.paused", resumed: "company.resumed", stopped: "company.stopped", reactivated: "company.reactivated",
  archived: "company.archived", restored: "company.restored",
  user_created: "user.created", user_assigned: "user.assigned", user_updated: "user.updated", user_removed: "user.removed",
};

/** Queues one event for every active address that listens to it. */
export async function emitPlatformEvent(event: PlatformEvent, payload: Record<string, unknown>, db: Pick<Db, "select" | "insert"> = getDb()) {
  const hooks = await db.select({ id: s.platformWebhook.id }).from(s.platformWebhook).where(and(eq(s.platformWebhook.active, true), sql`${event} = ANY(${s.platformWebhook.events})`));
  if (hooks.length) await db.insert(s.platformWebhookDelivery).values(hooks.map((h) => ({ webhookId: h.id, event, payload })));
  return hooks.length;
}

/** What an event says about its company: commercial facts only, never its customers or chats. */
async function companyFacts(id: string, db: Pick<Db, "select">) {
  const [c] = await db.select().from(s.company).where(eq(s.company.id, id));
  if (!c || c.isDemo || c.isOperator) return null;
  return { id: c.id, name: c.name, slug: c.slug, status: c.status, plan: c.plan, trial_ends_at: c.trialEndsAt, subscription_ends_at: c.subscriptionEndsAt };
}
export async function companyEvent(event: PlatformEvent, companyId: string, extra: Record<string, unknown>, db: Db = getDb()) {
  const company = await companyFacts(companyId, db);
  return company ? emitPlatformEvent(event, { company, ...extra }, db) : 0;
}

/** Worker step: turns new platform-log rows into events. The place reached moves in the same transaction, so nothing is sent twice. */
export async function collectPlatformEvents(db: Db = getDb()) {
  return db.transaction(async (tx) => {
    const [cur] = await tx.select().from(s.platformSetting).where(eq(s.platformSetting.key, CURSOR)).for("update");
    if (!cur) return 0;
    await tx.execute(sql`select set_config('app.platform', '1', true)`);
    const rows = (await tx.execute<{ id: string; at: Date; company_id: string; action: string; entity_id: string; data: Record<string, unknown> | null }>(sql`select * from app.platform_events(${Number((cur.value as { after?: number }).after ?? 0)}::bigint, 200)`)).rows;
    if (!rows.length) return 0;
    let n = 0;
    for (const r of rows) {
      const event = OF_ACTION[r.action.replace(/^platform\./, "")];
      if (!event) continue;
      const company = await companyFacts(r.company_id, tx);
      if (!company) continue;
      n += await emitPlatformEvent(event, { company, ...(event.startsWith("user.") ? { user: { id: r.entity_id, ...(r.data ?? {}) } } : { change: r.data ?? {} }), happened_at: new Date(r.at).toISOString() }, tx);
    }
    await tx.update(s.platformSetting).set({ value: { after: Number(rows[rows.length - 1].id) }, updatedAt: new Date() }).where(eq(s.platformSetting.key, CURSOR));
    return n;
  });
}

/** Worker step: sends what is due, retries with growing gaps, and switches off an address after 50 failures in a row. */
export async function deliverPlatformWebhooks(db: Db = getDb(), now = new Date()) {
  const due = await db
    .select({ d: s.platformWebhookDelivery, url: s.platformWebhook.url, secret: s.platformWebhook.secretSealed, active: s.platformWebhook.active })
    .from(s.platformWebhookDelivery)
    .innerJoin(s.platformWebhook, eq(s.platformWebhook.id, s.platformWebhookDelivery.webhookId))
    .where(and(eq(s.platformWebhookDelivery.status, "pending"), lte(s.platformWebhookDelivery.nextAt, now)))
    .orderBy(asc(s.platformWebhookDelivery.createdAt))
    .limit(50);
  const off = due.filter((x) => !x.active).map((x) => x.d.id);
  if (off.length) await db.update(s.platformWebhookDelivery).set({ status: "failed", error: "address switched off" }).where(inArray(s.platformWebhookDelivery.id, off));
  let sent = 0;
  for (const { d, url, secret } of due.filter((x) => x.active)) {
    const { code, error } = await sendSigned(url, secret, { id: d.id, event: d.event, createdAt: d.createdAt, payload: d.payload }, now);
    const attempts = d.attempts + 1;
    await db
      .update(s.platformWebhookDelivery)
      .set(!error ? { status: "done", attempts, responseCode: code, error: null, deliveredAt: now } : { status: attempts >= BACKOFF_MIN.length ? "failed" : "pending", attempts, responseCode: code, error, nextAt: new Date(now.getTime() + BACKOFF_MIN[Math.min(attempts, BACKOFF_MIN.length) - 1] * 60e3) })
      .where(eq(s.platformWebhookDelivery.id, d.id));
    await db
      .update(s.platformWebhook)
      .set(!error ? { failures: 0, lastStatus: code, lastAt: now } : { failures: sql`${s.platformWebhook.failures} + 1`, lastStatus: code, lastAt: now, active: sql`${s.platformWebhook.failures} + 1 < 50` })
      .where(eq(s.platformWebhook.id, d.webhookId));
    if (!error) sent++;
  }
  return sent;
}

/** Nightly: deliveries are kept 30 days, the log of API calls 90. */
export async function prunePlatformApi(db: Db = getDb(), now = new Date()) {
  await db.delete(s.platformWebhookDelivery).where(lte(s.platformWebhookDelivery.createdAt, new Date(now.getTime() - 30 * 86_400_000)));
  await db.delete(s.platformApiLog).where(lte(s.platformApiLog.at, new Date(now.getTime() - 90 * 86_400_000)));
}
