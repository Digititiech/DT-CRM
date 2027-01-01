/**
 * Platform-level operations (platform admin / staff). Companies themselves are
 * not tenant rows; everything created *inside* a company goes through
 * withSystem(companyId) so RLS still applies.
 */
import { COUNTRY, countryOfCurrency, type CountryCode } from "@/lib/settings/country";
import { eq, sql } from "drizzle-orm";
import { mailReady } from "@/lib/mail/mailer";
import { sendInvite } from "@/lib/mail/password-links";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { getDb, withActor, withSystem, type Actor, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { CONTACT_FIELDS_KEY, defaultContactFields, defaultTypes } from "@/lib/work/defaults";
import { sanitizeCompanyFeatures, sanitizePermissions, type CompanyFeatures, type Permissions } from "@/lib/permissions/features";
import { canPlatform, type PlatformPerm } from "./staff";

export type PlatformUser = { id: string; platformRole: "admin" | "staff" | null; platformPermissions?: Record<string, boolean> };

/** "admin" = platform admins only; otherwise the named platform permission. */
function requirePlatform(u: PlatformUser, need: "admin" | PlatformPerm = "companies.view") {
  if (need === "admin" ? u.platformRole !== "admin" : !canPlatform(u, need)) throw new Error("forbidden");
}

export const slugify = (v: string) =>
  v
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/** Gives a company its default ticket types and settings (idempotent). */
export async function seedCompany(companyId: string, db: Db = getDb()) {
  await withSystem(
    companyId,
    async (tx) => {
      for (const t of defaultTypes)
        await tx
          .insert(s.workItemType)
          .values({ key: t.key, nameAr: t.nameAr, nameEn: t.nameEn, stages: t.stages, fields: t.fields, rules: t.rules, position: t.position })
          .onConflictDoNothing({ target: [s.workItemType.companyId, s.workItemType.key] });
      await tx
        .insert(s.setting)
        .values({ key: CONTACT_FIELDS_KEY, value: defaultContactFields })
        .onConflictDoNothing({ target: [s.setting.companyId, s.setting.key] });
    },
    db,
  );
}

/** Creates a company with its owner (a company admin). Platform admin only. */
export async function createCompany(
  by: PlatformUser,
  v: { name: string; slug?: string; owner: { name: string; email: string; password: string }; features?: CompanyFeatures; limits?: Record<string, number>; houseContactId?: string; country?: CountryCode },
  db: Db = getDb(),
) {
  requirePlatform(by, "companies.edit");
  if (!v.name.trim()) throw new Error("company name is required");
  if (!v.owner.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.owner.email.trim())) throw new Error("owner name and a valid email are required");
  const invite = !v.owner.password;
  if (!invite && v.owner.password.length < 10) throw new Error("password must be at least 10 characters");
  if (invite && !(await mailReady(db))) throw new Error("set a password, or set up the platform mail server to send an invite");
  const email = v.owner.email.trim().toLowerCase();
  const slug = slugify(v.slug || v.name) || `co-${Date.now()}`;
  const taken = await db.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, email));
  if (taken.length) throw new Error("this email already has an account");
  const sameSlug = await db.select({ id: s.company.id }).from(s.company).where(eq(s.company.slug, slug));
  if (sameSlug.length) throw new Error("this short link is already used by another company");
  const [c] = await db
    .insert(s.company)
    .values({ name: v.name.trim(), slug, features: sanitizeCompanyFeatures(v.features ?? {}), limits: v.limits ?? {} })
    .returning();
  const ownerId = randomUUID();
  try {
    await seedCompany(c.id, db);
    const hash = invite ? null : await hashPassword(v.owner.password);
    await withSystem(
      c.id,
      async (tx) => {
        await tx.insert(s.user).values({ id: ownerId, name: v.owner.name.trim(), email, role: "admin", emailVerified: true, active: !invite });
        if (hash) await tx.insert(s.account).values({ id: randomUUID(), accountId: ownerId, providerId: "credential", userId: ownerId, password: hash });
        await tx.insert(s.auditLog).values({ actorUserId: by.id, entity: "company", entityId: c.id, action: "platform.created", data: { name: c.name, owner: email } });
        // A new company starts from the platform's defaults (Platform → Settings → New companies).
        const { getPlatformConfig } = await import("./config");
        const { DEFAULTS } = await import("@/lib/settings/company");
        const n = (await getPlatformConfig(db)).newCompany;
        // A country chosen for this company brings its currency and time zone; otherwise the platform's defaults.
        const place = v.country && v.country !== "OTHER" ? { country: v.country, currency: COUNTRY[v.country].currency, timeZone: COUNTRY[v.country].timeZone } : { country: v.country ?? countryOfCurrency(n.currency), currency: n.currency, timeZone: n.timeZone };
        const rows = [
          { key: "settings.region", value: { ...DEFAULTS.region, ...place, defaultLocale: n.defaultLocale } },
          { key: "settings.customers", value: { ...DEFAULTS.customers, archiveDays: n.archiveDays } },
          { key: "settings.campaigns", value: { ...DEFAULTS.campaigns, batchSize: n.campaignBatch, intervalMin: n.campaignWaitMin, intervalMax: n.campaignWaitMax, dailyCap: n.campaignDailyCap } },
        ];
        for (const r of rows) await tx.insert(s.setting).values(r).onConflictDoNothing({ target: [s.setting.companyId, s.setting.key] });
      },
      db,
    );
  } catch (e) {
    // Never leave a half-made company behind.
    await db.delete(s.company).where(eq(s.company.id, c.id));
    throw e;
  }
  // The owner always gets an email: a set-password link (no password ever goes by email).
  const mail = await sendInvite(ownerId, db).catch(() => "failed" as const);
  const { syncTenant } = await import("./house");
  await syncTenant(c.id, `أُنشئ حساب الشركة على المنصة (المالك: ${email}).`, db, { contactId: v.houseContactId });
  return { companyId: c.id, ownerId, slug, mail };
}

export async function listCompanies(by: PlatformUser, db: Db = getDb()) {
  requirePlatform(by);
  const rows = await db.select().from(s.company).orderBy(s.company.name);
  const counts = await db.execute<{ company_id: string; n: number }>(sql`SELECT company_id, count(*)::int AS n FROM "user" WHERE company_id IS NOT NULL GROUP BY company_id`);
  const n = new Map(counts.rows.map((r) => [r.company_id, r.n]));
  return rows.map((r) => ({ ...r, users: n.get(r.id) ?? 0 }));
}

/** Removes a company that has no users yet (e.g. a mistaken or test entry). Platform admin only. */
export async function deleteEmptyCompany(by: PlatformUser, companyId: string, db: Db = getDb()) {
  requirePlatform(by, "admin");
  const users = await db.select({ id: s.user.id }).from(s.user).where(eq(s.user.companyId, companyId)).limit(1);
  if (users.length) throw new Error("company has users; it cannot be deleted here");
  const r = await db.delete(s.company).where(eq(s.company.id, companyId)).returning({ id: s.company.id });
  if (!r.length) throw new Error("company not found");
}

/** Platform admin turns features on or off for a whole company. */
export async function setCompanyFeatures(by: PlatformUser, companyId: string, features: unknown, db: Db = getDb()) {
  requirePlatform(by, "companies.edit");
  const clean = sanitizeCompanyFeatures(features);
  await db.update(s.company).set({ features: clean }).where(eq(s.company.id, companyId));
  await withSystem(companyId, (tx) => tx.insert(s.auditLog).values({ actorUserId: by.id, entity: "company", entityId: companyId, action: "platform.features", data: clean }), db);
  return clean;
}

/**
 * A platform user switches the company they work in (null = back to the
 * platform). Recorded in the target company's audit log.
 */
export async function switchCompany(by: PlatformUser, sessionId: string, companyId: string | null, db: Db = getDb()) {
  requirePlatform(by, companyId ? "companies.enter" : "companies.view");
  if (companyId) {
    const [c] = await db.select({ id: s.company.id }).from(s.company).where(eq(s.company.id, companyId));
    if (!c) throw new Error("company not found");
  }
  await db.update(s.session).set({ activeCompanyId: companyId }).where(eq(s.session.id, sessionId));
  if (companyId)
    await withSystem(companyId, (tx) => tx.insert(s.auditLog).values({ actorUserId: by.id, entity: "company", entityId: companyId, action: "platform.entered" }), db);
}

/** Company admin sets an employee's permission matrix (RLS keeps it inside the company). */
export async function setUserPermissions(actor: Actor, userId: string, input: unknown, db: Db = getDb(), more: { /** The employee's own discount cap in percent; null = the company's general one. */ maxDiscount?: number | null } = {}): Promise<Permissions> {
  if (actor.kind !== "system" && actor.role !== "admin") throw new Error("forbidden");
  const clean = sanitizePermissions(input);
  const cap = more.maxDiscount;
  if (typeof cap === "number" && !(cap >= 0 && cap <= 100)) throw new Error("the discount cap is between 0 and 100");
  await withActor(
    actor,
    async (tx) => {
      const res = await tx.update(s.user).set({ permissions: clean, ...(cap === undefined ? {} : { maxDiscountPct: cap === null ? null : String(cap) }), updatedAt: new Date() }).where(eq(s.user.id, userId)).returning({ id: s.user.id });
      if (!res.length) throw new Error("user not found");
      await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "user", entityId: userId, action: "permissions", data: cap === undefined ? clean : { ...clean, maxDiscount: cap } });
    },
    db,
  );
  return clean;
}
