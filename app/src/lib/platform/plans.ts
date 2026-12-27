import { and, count, eq, ne, sql } from "drizzle-orm";
import { getDb, withSystem, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { FEATURE_KEYS } from "@/lib/permissions/features";
import { canPlatform, type PlatformActor } from "./staff";
import { getPlatformConfig } from "./config";

/**
 * Packages (basic / pro / full): which features a company has and its limits.
 * Changing a company's package rewrites its feature switches and limits; data
 * of a feature that is switched off is kept and comes back on upgrade.
 */
export const PLAN_KEYS = ["basic", "pro", "full", "partner"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];
export type Limits = { users: number | null; numbers: number | null; storageGb: number | null };
/** billing "free": no subscription and no end date (partners); such companies are never suspended for non-payment. */
export type Plan = { nameAr: string; nameEn: string; features: string[]; limits: Limits; billing: "paid" | "free" };
export const GRACE_DAYS = 7;

const BASIC = ["inbox", "team_inbox", "notes", "templates", "contacts", "assignment", "tags", "tasks", "work", "forms", "numbers", "users", "company", "pipelines_setup"];
const PRO = [...BASIC, "scheduled", "automations", "reports", "campaigns", "finance"];
export const DEFAULT_PLANS: Record<PlanKey, Plan> = {
  basic: { nameAr: "الأساسية", nameEn: "Basic", features: BASIC, limits: { users: 5, numbers: 2, storageGb: 5 }, billing: "paid" },
  pro: { nameAr: "الاحترافية", nameEn: "Professional", features: PRO, limits: { users: 20, numbers: 5, storageGb: 25 }, billing: "paid" },
  full: { nameAr: "الكاملة", nameEn: "Complete", features: [...FEATURE_KEYS], limits: { users: null, numbers: null, storageGb: 100 }, billing: "paid" },
  partner: { nameAr: "الشركاء", nameEn: "Partners", features: [...FEATURE_KEYS], limits: { users: null, numbers: null, storageGb: 100 }, billing: "free" },
};

export async function getPlans(db: Db = getDb()): Promise<Record<PlanKey, Plan>> {
  const [row] = await db.select().from(s.platformSetting).where(eq(s.platformSetting.key, "plans"));
  const saved = (row?.value ?? {}) as Partial<Record<PlanKey, Plan>>;
  return Object.fromEntries(PLAN_KEYS.map((k) => [k, { ...DEFAULT_PLANS[k], ...(saved[k] ?? {}) }])) as Record<PlanKey, Plan>;
}

const limit = (v: unknown) => (v === null || v === "" || v === undefined ? null : Math.max(0, Math.floor(Number(v)) || 0));

export async function savePlans(by: PlatformActor, plans: Record<string, { nameAr?: string; nameEn?: string; features?: string[]; limits?: Partial<Record<keyof Limits, unknown>>; billing?: string }>, db: Db = getDb()) {
  if (!canPlatform(by, "plans")) throw new Error("forbidden");
  const cur = await getPlans(db);
  const value = Object.fromEntries(
    PLAN_KEYS.map((k) => {
      const p = plans[k] ?? {};
      return [
        k,
        {
          nameAr: p.nameAr?.trim() || cur[k].nameAr,
          nameEn: p.nameEn?.trim() || cur[k].nameEn,
          features: (p.features ?? cur[k].features).filter((f) => (FEATURE_KEYS as readonly string[]).includes(f)),
          limits: { users: limit(p.limits?.users ?? cur[k].limits.users), numbers: limit(p.limits?.numbers ?? cur[k].limits.numbers), storageGb: limit(p.limits?.storageGb ?? cur[k].limits.storageGb) },
          billing: p.billing === "free" || p.billing === "paid" ? p.billing : cur[k].billing,
        },
      ];
    }),
  );
  await db.insert(s.platformSetting).values({ key: "plans", value }).onConflictDoUpdate({ target: s.platformSetting.key, set: { value, updatedAt: new Date() } });
  return value as Record<PlanKey, Plan>;
}

const featureMap = (features: string[]) => Object.fromEntries(FEATURE_KEYS.map((k) => [k, features.includes(k)]));
/** Records a subscriber change in the platform's own CRM (best effort). */
const house = async (companyId: string, event: string | undefined, db: Db) => (await import("./house")).syncTenant(companyId, event, db);
export const isOperator = async (db: Db, companyId: string) => !!(await db.select({ x: s.company.isOperator }).from(s.company).where(eq(s.company.id, companyId)))[0]?.x;

export const audit = (db: Db, companyId: string, by: PlatformActor | null, action: string, data: Record<string, unknown>) =>
  withSystem(companyId, (tx) => tx.insert(s.auditLog).values({ actorUserId: by?.id ?? null, entity: "company", entityId: companyId, action, data }), db);

/** Upgrade or downgrade: the company gets the package's features and limits. */
export async function setCompanyPlan(by: PlatformActor, companyId: string, plan: PlanKey, db: Db = getDb()) {
  if (!canPlatform(by, "companies.edit")) throw new Error("forbidden");
  if (!PLAN_KEYS.includes(plan)) throw new Error("unknown plan");
  const p = (await getPlans(db))[plan];
  const [prev] = await db.select({ plan: s.company.plan }).from(s.company).where(eq(s.company.id, companyId));
  if (!prev) throw new Error("not found");
  if (await isOperator(db, companyId)) throw new Error("the platform's own company keeps every feature");
  const free = p.billing === "free";
  await db
    .update(s.company)
    .set({ plan, features: featureMap(p.features), limits: p.limits, ...(free ? { trialEndsAt: null, subscriptionEndsAt: null, status: sql`CASE WHEN ${s.company.status} IN ('trial','suspended') THEN 'active' ELSE ${s.company.status} END` } : {}) })
    .where(eq(s.company.id, companyId));
  await audit(db, companyId, by, "platform.plan", { from: prev.plan, to: plan });
  await house(companyId, `تغيّرت الباقة إلى «${p.nameAr}».`, db);
}

/** Activate, suspend, or put on trial; and the paid-until / trial-end dates. */
export async function setCompanyService(
  by: PlatformActor,
  companyId: string,
  v: { status?: "active" | "trial" | "suspended"; trialEndsAt?: Date | null; subscriptionEndsAt?: Date | null; notes?: string | null },
  db: Db = getDb(),
) {
  if (!canPlatform(by, "companies.edit")) throw new Error("forbidden");
  const [c] = await db.select().from(s.company).where(eq(s.company.id, companyId));
  if (!c) throw new Error("not found");
  if (c.status === "archived") throw new Error("restore the company first");
  if (v.status && (c.status === "paused" || c.status === "cancelled")) throw new Error("resume or reactivate the company first");
  if (v.status && c.isOperator) throw new Error("the platform's own company is always active");
  const set: Partial<typeof s.company.$inferInsert> = {};
  if (v.status) set.status = v.status;
  if (v.trialEndsAt !== undefined) set.trialEndsAt = v.trialEndsAt;
  if (v.subscriptionEndsAt !== undefined) set.subscriptionEndsAt = v.subscriptionEndsAt;
  if (v.notes !== undefined) set.notes = v.notes?.slice(0, 4000) || null;
  await db.update(s.company).set(set).where(eq(s.company.id, companyId));
  if (v.status === "suspended") await db.execute(sql`DELETE FROM session WHERE user_id IN (SELECT id FROM "user" WHERE company_id = ${companyId} AND platform_role IS NULL)`);
  await audit(db, companyId, by, "platform.service", { from: c.status, ...v, notes: v.notes !== undefined ? "(changed)" : undefined });
  const bits = [
    v.status && v.status !== c.status ? `الحالة: ${v.status}` : null,
    v.subscriptionEndsAt !== undefined && v.subscriptionEndsAt?.getTime() !== c.subscriptionEndsAt?.getTime() ? `مدفوع حتى: ${v.subscriptionEndsAt ? v.subscriptionEndsAt.toISOString().slice(0, 10) : "—"}` : null,
    v.trialEndsAt !== undefined && v.trialEndsAt?.getTime() !== c.trialEndsAt?.getTime() ? `نهاية التجربة: ${v.trialEndsAt ? v.trialEndsAt.toISOString().slice(0, 10) : "—"}` : null,
  ].filter(Boolean);
  await house(companyId, bits.length ? `تحديث الاشتراك — ${bits.join("، ")}.` : undefined, db);
}

/** Worker step: trials that ended and subscriptions past their grace are suspended. */
export async function sweepSubscriptions(db: Db = getDb(), now = new Date()) {
  const { graceDays } = (await getPlatformConfig(db)).billing;
  const graceEdge = new Date(now.getTime() - graceDays * 86_400_000);
  const plans = await getPlans(db);
  const free = PLAN_KEYS.filter((k) => plans[k].billing === "free");
  const freeSql = free.length ? sql`AND ${s.company.plan} NOT IN (${sql.join(free.map((k) => sql`${k}`), sql`, `)})` : sql``;
  const due = await db
    .select({ id: s.company.id, status: s.company.status })
    .from(s.company)
    .where(
      sql`((${s.company.status} = 'trial' AND ${s.company.trialEndsAt} IS NOT NULL AND ${s.company.trialEndsAt} <= ${now})
       OR (${s.company.status} = 'active' AND ${s.company.subscriptionEndsAt} IS NOT NULL AND ${s.company.subscriptionEndsAt} <= ${graceEdge})) AND NOT ${s.company.isOperator} ${freeSql}`,
    );
  for (const c of due) {
    await db.update(s.company).set({ status: "suspended" }).where(eq(s.company.id, c.id));
    await audit(db, c.id, null, "platform.auto_suspended", { from: c.status });
    await house(c.id, c.status === "trial" ? "أُوقفت تلقائياً: انتهت التجربة." : "أُوقفت تلقائياً: انتهت مهلة السداد.", db);
  }
  return due.length;
}

/** What a company admin should be told in the app: trial ending, renewal due, or in grace. */
export function serviceNotice(
  c: { status: string; trialEndsAt: Date | null; subscriptionEndsAt: Date | null; plan?: string },
  now = new Date(),
  opts: { graceDays: number; renewNoticeDays: number; freePlans?: string[] } = { graceDays: GRACE_DAYS, renewNoticeDays: 14 },
) {
  if (c.plan && opts.freePlans?.includes(c.plan)) return null;
  const days = (d: Date) => Math.ceil((d.getTime() - now.getTime()) / 86_400_000);
  if (c.status === "trial" && c.trialEndsAt) return { kind: "trial" as const, days: Math.max(0, days(c.trialEndsAt)), date: c.trialEndsAt };
  if (c.status === "active" && c.subscriptionEndsAt) {
    const left = days(c.subscriptionEndsAt);
    if (left < 0) return { kind: "grace" as const, days: Math.max(0, opts.graceDays + left), date: c.subscriptionEndsAt };
    if (left <= opts.renewNoticeDays) return { kind: "renew" as const, days: left, date: c.subscriptionEndsAt };
  }
  return null;
}

/** Checked before adding an employee or a WhatsApp number. */
export async function assertWithinLimit(tx: Tx, companyId: string, what: "users" | "numbers") {
  const [c] = await tx.select({ limits: s.company.limits }).from(s.company).where(eq(s.company.id, companyId));
  const max = (c?.limits as Partial<Limits> | undefined)?.[what];
  if (!max) return; // null / missing / 0 = no limit (older companies were saved with 0)
  const [{ n }] =
    what === "users"
      ? await tx.select({ n: count() }).from(s.user).where(and(eq(s.user.companyId, companyId), eq(s.user.active, true)))
      : await tx.select({ n: count() }).from(s.whatsappNumber).where(and(eq(s.whatsappNumber.companyId, companyId), ne(s.whatsappNumber.status, "archive"), ne(s.whatsappNumber.type, "email")));
  if (n >= max) throw new Error(`limit reached: ${what} ${max}`);
}

