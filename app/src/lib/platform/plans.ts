import { QR_TYPES } from "@/lib/channels";
import { and, count, eq, ne, sql, inArray } from "drizzle-orm";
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
/** Limits of a package. A company's own row may also hold what it bought on top: extraUsers, extraNumbers. */
export type Limits = { users: number | null; numbers: number | null; storageGb: number | null };
export type Extras = { extraUsers: number; extraNumbers: number };
export const PLAN_CURRENCIES = ["AED", "OMR", "SAR", "QAR", "KWD", "BHD", "USD"] as const;
/** Prices without VAT; null = not priced yet. The offer replaces the package price while it is on and not past its end date. */
export type Pricing = {
  currency: string;
  monthly: number | null;
  yearly: number | null;
  extraUser: number | null;
  extraNumber: number | null;
  offer: { on: boolean; label: string; monthly: number | null; yearly: number | null; endsOn: string | null };
};
export const NO_PRICING: Pricing = { currency: "AED", monthly: null, yearly: null, extraUser: null, extraNumber: null, offer: { on: false, label: "", monthly: null, yearly: null, endsOn: null } };
/** billing "free": no subscription and no end date (partners); such companies are never suspended for non-payment. */
export type Plan = { nameAr: string; nameEn: string; features: string[]; limits: Limits; billing: "paid" | "free"; pricing: Pricing };
export const GRACE_DAYS = 7;

/** Advanced automation and its parts: in every package until the owner takes them out (2026-12-28). */
const FLOWS = ["flows", "flows_time", "flows_branches", "flows_finance", "flows_api"];
const BASIC = [...FLOWS, "inbox", "team_inbox", "notes", "templates", "contacts", "assignment", "tags", "tasks", "work", "forms", "numbers", "users", "company", "pipelines_setup"];
const PRO = [...BASIC, "scheduled", "automations", "reports", "campaigns", "finance"];
export const DEFAULT_PLANS: Record<PlanKey, Plan> = {
  basic: { nameAr: "الأساسية", nameEn: "Basic", features: BASIC, limits: { users: 5, numbers: 2, storageGb: 5 }, billing: "paid", pricing: NO_PRICING },
  pro: { nameAr: "الاحترافية", nameEn: "Professional", features: PRO, limits: { users: 20, numbers: 5, storageGb: 25 }, billing: "paid", pricing: NO_PRICING },
  full: { nameAr: "الكاملة", nameEn: "Complete", features: [...FEATURE_KEYS], limits: { users: 20, numbers: 5, storageGb: 100 }, billing: "paid", pricing: NO_PRICING },
  partner: { nameAr: "الشركاء", nameEn: "Partners", features: [...FEATURE_KEYS], limits: { users: null, numbers: null, storageGb: 100 }, billing: "free", pricing: NO_PRICING },
};

export async function getPlans(db: Db = getDb()): Promise<Record<PlanKey, Plan>> {
  const [row] = await db.select().from(s.platformSetting).where(eq(s.platformSetting.key, "plans"));
  const saved = (row?.value ?? {}) as Partial<Record<PlanKey, Plan>>;
  return Object.fromEntries(PLAN_KEYS.map((k) => [k, { ...DEFAULT_PLANS[k], ...(saved[k] ?? {}), pricing: cleanPricing(saved[k]?.pricing) }])) as Record<PlanKey, Plan>;
}

const price = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1000) / 1000 : null;
};
type PricingInput = { [K in keyof Omit<Pricing, "offer">]?: unknown } & { offer?: { [K in keyof Pricing["offer"]]?: unknown } };
function cleanPricing(v: PricingInput | undefined): Pricing {
  const o = v?.offer ?? {};
  return {
    currency: (PLAN_CURRENCIES as readonly string[]).includes(String(v?.currency)) ? String(v?.currency) : "AED",
    monthly: price(v?.monthly),
    yearly: price(v?.yearly),
    extraUser: price(v?.extraUser),
    extraNumber: price(v?.extraNumber),
    offer: { on: o.on === true, label: String(o.label ?? "").trim().slice(0, 80), monthly: price(o.monthly), yearly: price(o.yearly), endsOn: /^\d{4}-\d{2}-\d{2}$/.test(String(o.endsOn ?? "")) ? String(o.endsOn) : null },
  };
}

/** Is the package's offer running now? It ends at the end of its last day, UAE time. */
export const offerRunning = (p: Pricing, now = new Date()) => p.offer.on && (!p.offer.endsOn || now < new Date(`${p.offer.endsOn}T23:59:59+04:00`));

/** What a company pays per period: package (or its running offer) plus the numbers and users bought on top. Null when the package has no price. */
export function subscriptionPrice(plan: Plan, extras: Partial<Extras>, period: "monthly" | "yearly", now = new Date()) {
  if (plan.billing === "free") return null;
  const p = plan.pricing;
  const offer = offerRunning(p, now) ? p.offer[period] : null;
  const base = offer ?? p[period];
  if (base === null) return null;
  const months = period === "yearly" ? 12 : 1;
  const add = ((extras.extraUsers ?? 0) * (p.extraUser ?? 0) + (extras.extraNumbers ?? 0) * (p.extraNumber ?? 0)) * months;
  return { base, extras: add, total: Math.round((base + add) * 1000) / 1000, currency: p.currency, offer: offer !== null };
}

const limit = (v: unknown) => (v === null || v === "" || v === undefined ? null : Math.max(0, Math.floor(Number(v)) || 0));

export async function savePlans(by: PlatformActor, plans: Record<string, { nameAr?: string; nameEn?: string; features?: string[]; limits?: Partial<Record<keyof Limits, unknown>>; billing?: string; pricing?: PricingInput }>, db: Db = getDb(), applyNow = false) {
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
          pricing: p.pricing ? cleanPricing(p.pricing) : cur[k].pricing,
        },
      ];
    }),
  );
  await db.insert(s.platformSetting).values({ key: "plans", value }).onConflictDoUpdate({ target: s.platformSetting.key, set: { value, updatedAt: new Date() } });
  if (applyNow) await applyChanges(by, cur, value as Record<PlanKey, Plan>, db);
  return value as Record<PlanKey, Plan>;
}

/**
 * Gives companies already on a package the features switched on or off in this save, and nothing
 * else: what was set by hand for one company, and the limits, stay.
 */
async function applyChanges(by: PlatformActor, before: Record<PlanKey, Plan>, now: Record<PlanKey, Plan>, db: Db) {
  for (const k of PLAN_KEYS) {
    const diff = Object.fromEntries(FEATURE_KEYS.filter((f) => before[k].features.includes(f) !== now[k].features.includes(f)).map((f) => [f, now[k].features.includes(f)]));
    if (!Object.keys(diff).length) continue;
    const rows = await db.update(s.company).set({ features: sql`${s.company.features} || ${JSON.stringify(diff)}::jsonb` }).where(and(eq(s.company.plan, k), eq(s.company.isOperator, false))).returning({ id: s.company.id });
    for (const c of rows) await audit(db, c.id, by, "platform.features", { plan: k, ...diff });
  }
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
  const [prev] = await db.select({ plan: s.company.plan, limits: s.company.limits }).from(s.company).where(eq(s.company.id, companyId));
  if (!prev) throw new Error("not found");
  if (await isOperator(db, companyId)) throw new Error("the platform's own company keeps every feature");
  const free = p.billing === "free";
  await db
    .update(s.company)
    .set({ plan, features: featureMap(p.features), limits: { ...p.limits, ...extrasOf(prev.limits) }, ...(free ? { trialEndsAt: null, subscriptionEndsAt: null, status: sql`CASE WHEN ${s.company.status} IN ('trial','suspended') THEN 'active' ELSE ${s.company.status} END` } : {}) })
    .where(eq(s.company.id, companyId));
  await audit(db, companyId, by, "platform.plan", { from: prev.plan, to: plan });
  await house(companyId, `تغيّرت الباقة إلى «${p.nameAr}».`, db);
}

export const extrasOf = (limits: unknown): Extras => {
  const l = (limits ?? {}) as Partial<Extras>;
  return { extraUsers: Math.max(0, Number(l.extraUsers) || 0), extraNumbers: Math.max(0, Number(l.extraNumbers) || 0) };
};

/** Numbers and users a company buys on top of its package. They stay when the package changes. */
export async function setCompanyExtras(by: PlatformActor, companyId: string, v: { extraUsers?: unknown; extraNumbers?: unknown }, db: Db = getDb()) {
  if (!canPlatform(by, "companies.edit")) throw new Error("forbidden");
  const n = (x: unknown) => Math.min(1000, Math.max(0, Math.floor(Number(x)) || 0));
  const next: Extras = { extraUsers: n(v.extraUsers), extraNumbers: n(v.extraNumbers) };
  const [c] = await db.select({ limits: s.company.limits }).from(s.company).where(eq(s.company.id, companyId));
  if (!c) throw new Error("not found");
  const prev = extrasOf(c.limits);
  if (prev.extraUsers === next.extraUsers && prev.extraNumbers === next.extraNumbers) return;
  await db.update(s.company).set({ limits: sql`${s.company.limits} || ${JSON.stringify(next)}::jsonb` }).where(eq(s.company.id, companyId));
  await audit(db, companyId, by, "platform.extras", { from: prev, to: next });
  await house(companyId, `إضافات الاشتراك: أرقام إضافية ${next.extraNumbers}، مستخدمون إضافيون ${next.extraUsers}.`, db);
}

/** A company's real limit: its package's plus what it bought on top (null = no limit). */
export const totalLimit = (limits: unknown, what: "users" | "numbers") => {
  const max = (limits as Partial<Limits> | undefined)?.[what];
  if (!max) return null; // null / missing / 0 = no limit (older companies were saved with 0)
  const x = extrasOf(limits);
  return max + (what === "users" ? x.extraUsers : x.extraNumbers);
};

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
  const max = totalLimit(c?.limits, what);
  if (!max) return;
  const [{ n }] =
    what === "users"
      ? await tx.select({ n: count() }).from(s.user).where(and(eq(s.user.companyId, companyId), eq(s.user.active, true)))
      : await tx.select({ n: count() }).from(s.whatsappNumber).where(and(eq(s.whatsappNumber.companyId, companyId), ne(s.whatsappNumber.status, "archive"), inArray(s.whatsappNumber.type, [...QR_TYPES])));
  if (n >= max) throw new Error(`limit reached: ${what} ${max}`);
}

