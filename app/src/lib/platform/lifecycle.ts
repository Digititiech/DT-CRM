import { and, eq, isNotNull, lte, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { canPlatform, type PlatformActor } from "./staff";
import { audit } from "./plans";
import { syncTenant } from "./house";

/**
 * Company lifecycle, as a SaaS operator runs it:
 *  trial / active ──pause──▶ paused ──resume (by hand or at resume_at)──▶ back to what it was
 *  any live state ──stop──▶ cancelled (full stop, data kept) ──reactivate──▶ active
 *  any state ──delete (typed «حذف»)──▶ archived (bin) ──after the purge hours──▶ gone
 * While paused, the paid-until and trial-end dates can be pushed forward by the length of the pause.
 * Only "active" and "trial" companies can sign in or send; incoming WhatsApp messages are still stored.
 */
export const LIVE_STATUSES = ["active", "trial"] as const;
export const BLOCKED_STATUSES = ["paused", "suspended", "cancelled", "archived"] as const;

const signOutStaff = (db: Db, companyId: string) =>
  db.execute(sql`DELETE FROM session WHERE user_id IN (SELECT id FROM "user" WHERE company_id = ${companyId} AND platform_role IS NULL)`);

async function load(db: Db, companyId: string) {
  const [c] = await db.select().from(s.company).where(eq(s.company.id, companyId));
  if (!c) throw new Error("not found");
  if (c.isOperator) throw new Error("the platform's own company cannot be paused or stopped");
  return c;
}

/** Temporary pause: nobody in the company can sign in and nothing is sent, until resumed. */
export async function pauseCompany(by: PlatformActor, companyId: string, v: { resumeAt?: Date | null; extend?: boolean }, db: Db = getDb(), now = new Date()) {
  if (!canPlatform(by, "companies.edit")) throw new Error("forbidden");
  const c = await load(db, companyId);
  if (!["active", "trial", "suspended"].includes(c.status)) throw new Error(`a ${c.status} company cannot be paused`);
  if (v.resumeAt && v.resumeAt <= now) throw new Error("the resume date must be in the future");
  await db
    .update(s.company)
    .set({ status: "paused", statusBefore: c.status, pausedAt: now, resumeAt: v.resumeAt ?? null, pauseExtends: v.extend ?? true })
    .where(eq(s.company.id, companyId));
  await signOutStaff(db, companyId);
  await audit(db, companyId, by, "platform.paused", { from: c.status, resumeAt: v.resumeAt ?? null, extend: v.extend ?? true });
  await syncTenant(companyId, `أُوقفت مؤقتاً${v.resumeAt ? ` حتى ${v.resumeAt.toISOString().slice(0, 10)}` : ""}${v.extend ?? true ? "، مع تمديد الاشتراك بمدة الإيقاف" : ""}.`, db);
}

/** Ends a pause; with pauseExtends, the paid-until and trial-end dates move forward by the paused time. */
export async function resumeCompany(by: PlatformActor | null, companyId: string, db: Db = getDb(), now = new Date()) {
  if (by && !canPlatform(by, "companies.edit")) throw new Error("forbidden");
  const c = await load(db, companyId);
  if (c.status !== "paused") throw new Error("the company is not paused");
  const ms = c.pausedAt ? Math.max(0, now.getTime() - c.pausedAt.getTime()) : 0;
  const push = (d: Date | null) => (d && c.pauseExtends ? new Date(d.getTime() + ms) : d);
  const back = c.statusBefore === "trial" || c.statusBefore === "suspended" ? c.statusBefore : "active";
  await db
    .update(s.company)
    .set({ status: back, statusBefore: null, pausedAt: null, resumeAt: null, trialEndsAt: push(c.trialEndsAt), subscriptionEndsAt: push(c.subscriptionEndsAt) })
    .where(eq(s.company.id, companyId));
  await audit(db, companyId, by, "platform.resumed", { to: back, pausedDays: Math.round(ms / 86_400_000), extended: c.pauseExtends, auto: !by });
  await syncTenant(companyId, `استُؤنفت الخدمة${by ? "" : " تلقائياً"} بعد ${Math.round(ms / 86_400_000)} يوم إيقاف.`, db);
  return back;
}

/** Full stop: sign-in and sending stop for good; data is kept until the company is deleted. Reversible. */
export async function stopCompany(by: PlatformActor, companyId: string, db: Db = getDb(), now = new Date()) {
  if (!canPlatform(by, "companies.edit")) throw new Error("forbidden");
  const c = await load(db, companyId);
  if (c.status === "archived" || c.status === "cancelled") throw new Error(`the company is already ${c.status}`);
  await db.update(s.company).set({ status: "cancelled", stoppedAt: now, statusBefore: null, pausedAt: null, resumeAt: null }).where(eq(s.company.id, companyId));
  await signOutStaff(db, companyId);
  await audit(db, companyId, by, "platform.stopped", { from: c.status });
  await syncTenant(companyId, "أُوقفت الخدمة نهائياً (البيانات محفوظة).", db);
}

/** Brings a stopped or suspended company back to active. */
export async function reactivateCompany(by: PlatformActor, companyId: string, db: Db = getDb()) {
  if (!canPlatform(by, "companies.edit")) throw new Error("forbidden");
  const c = await load(db, companyId);
  if (c.status !== "cancelled" && c.status !== "suspended") throw new Error(`a ${c.status} company cannot be reactivated`);
  await db.update(s.company).set({ status: "active", stoppedAt: null }).where(eq(s.company.id, companyId));
  await audit(db, companyId, by, "platform.reactivated", { from: c.status });
  await syncTenant(companyId, "أُعيد تفعيل الخدمة.", db);
}

/** Worker step: pauses whose resume date has come end by themselves. */
export async function resumeDuePauses(db: Db = getDb(), now = new Date()) {
  const due = await db
    .select({ id: s.company.id })
    .from(s.company)
    .where(and(eq(s.company.status, "paused"), isNotNull(s.company.resumeAt), lte(s.company.resumeAt, now)));
  for (const c of due) await resumeCompany(null, c.id, db, now);
  return due.length;
}

export const isLive = (status: string) => (LIVE_STATUSES as readonly string[]).includes(status);
