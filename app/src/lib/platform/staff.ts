import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";

/**
 * The platform team. A platform admin can do everything; platform staff only
 * what their permissions allow. Every company they enter is audited.
 */
export const PLATFORM_PERMS = ["companies.view", "companies.edit", "companies.enter", "plans", "import", "reports", "audit", "mail", "staff"] as const;
export type PlatformPerm = (typeof PLATFORM_PERMS)[number];
export type PlatformActor = { id: string; platformRole?: "admin" | "staff" | null; platformPermissions?: Record<string, boolean> };

export function canPlatform(u: PlatformActor, perm: PlatformPerm) {
  if (u.platformRole === "admin") return true;
  if (u.platformRole !== "staff") return false;
  if (perm === "staff" || perm === "mail") return false; // admin only
  return !!u.platformPermissions?.[perm] || perm === "companies.view";
}

export async function platformActor(userId: string, db: Db = getDb()): Promise<PlatformActor | null> {
  const [u] = await db.select({ id: s.user.id, role: s.user.platformRole, perms: s.user.platformPermissions, active: s.user.active }).from(s.user).where(eq(s.user.id, userId));
  if (!u?.active || (u.role !== "admin" && u.role !== "staff")) return null;
  return { id: u.id, platformRole: u.role, platformPermissions: (u.perms ?? {}) as Record<string, boolean> };
}

export async function listStaff(by: PlatformActor, db: Db = getDb()) {
  if (!canPlatform(by, "staff")) throw new Error("forbidden");
  return db
    .select({ id: s.user.id, name: s.user.name, email: s.user.email, role: s.user.platformRole, perms: s.user.platformPermissions, active: s.user.active, createdAt: s.user.createdAt, inHouse: sql<boolean>`${s.user.companyId} IS NOT NULL` })
    .from(s.user)
    .where(and(isNotNull(s.user.platformRole), or(isNull(s.user.companyId), houseUser)))
    .orderBy(s.user.name);
}

/** Employees of the platform's own CRM may also hold platform-console access (one account, both places). */
const houseUser = sql`${s.user.companyId} = (SELECT id FROM company WHERE is_operator)`;

export const cleanPerms = (p: Record<string, unknown>) => Object.fromEntries(PLATFORM_PERMS.filter((k) => p[k] === true && k !== "staff" && k !== "mail").map((k) => [k, true]));

/** Adds a platform team member and emails them a link to set their password. */
export async function inviteStaff(by: PlatformActor, v: { name: string; email: string; role: "admin" | "staff"; perms: Record<string, unknown> }, db: Db = getDb()) {
  if (!canPlatform(by, "staff")) throw new Error("forbidden");
  const email = v.email.trim().toLowerCase();
  if (!v.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("name and a valid email are required");
  const [taken] = await db.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, email));
  if (taken) throw new Error("email already used");
  const id = randomUUID();
  await db.insert(s.user).values({ id, name: v.name.trim(), email, role: "admin", companyId: null, platformRole: v.role, platformPermissions: v.role === "staff" ? cleanPerms(v.perms) : {}, emailVerified: true, active: false });
  const { sendInvite } = await import("@/lib/mail/password-links");
  const sent = await sendInvite(id, db);
  return { id, sent };
}

export async function updateStaff(by: PlatformActor, userId: string, v: { role: "admin" | "staff"; perms: Record<string, unknown>; active: boolean }, db: Db = getDb()) {
  if (!canPlatform(by, "staff")) throw new Error("forbidden");
  if (userId === by.id && (v.role !== "admin" || !v.active)) throw new Error("you can't remove your own admin access");
  const r = await db
    .update(s.user)
    .set({ platformRole: v.role, platformPermissions: v.role === "staff" ? cleanPerms(v.perms) : {}, active: v.active })
    .where(and(eq(s.user.id, userId), or(isNull(s.user.companyId), houseUser), isNotNull(s.user.platformRole)))
    .returning({ id: s.user.id });
  if (!r.length) throw new Error("not found");
  if (!v.active) await db.delete(s.session).where(eq(s.session.userId, userId));
}

/**
 * Gives an employee of the platform's own CRM access to the platform console (as platform staff
 * with the chosen permissions), or takes it away. Platform admin only; never for subscriber staff.
 */
export async function setHouseConsoleAccess(by: PlatformActor, userId: string, v: { enabled: boolean; perms: Record<string, unknown> }, db: Db = getDb()) {
  if (!canPlatform(by, "staff")) throw new Error("forbidden");
  if (userId === by.id) throw new Error("you can't change your own platform access here");
  const [row] = await db.select({ id: s.user.id, login: s.user.loginUserId }).from(s.user).where(and(eq(s.user.id, userId), houseUser));
  if (!row) throw new Error("only employees of the platform CRM can get platform access");
  // Someone who also works in other companies holds platform access on their sign-in account.
  userId = row.login ?? row.id;
  if (userId === by.id) throw new Error("you can't change your own platform access here");
  const [u] = await db.select({ role: s.user.platformRole }).from(s.user).where(eq(s.user.id, userId));
  if (u.role === "admin") throw new Error("platform admins are managed in Platform → Team");
  await db
    .update(s.user)
    .set({ platformRole: v.enabled ? "staff" : null, platformPermissions: v.enabled ? cleanPerms(v.perms) : {} })
    .where(eq(s.user.id, userId));
  if (!v.enabled) await db.update(s.session).set({ activeCompanyId: null }).where(eq(s.session.userId, userId));
}
