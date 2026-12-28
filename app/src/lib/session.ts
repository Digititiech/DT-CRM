/** The signed-in user's company, role and permissions (no sign-in service imports, so it is testable). */
import { getPlatformConfig } from "@/lib/platform/config";
import { released } from "@/lib/platform/rollout";
import { eq } from "drizzle-orm";
import { getDb, type Actor, type Db } from "@/db/client";
import * as schema from "@/db/schema";
import { hasExtra, type CompanyFeatures, type Permissions } from "@/lib/permissions/features";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: "admin" | "manager" | "agent";
  locale: string;
  /** The company this request works in: the user's own, or the one a platform user switched into. */
  companyId: string | null;
  companyName: string | null;
  /** True when a platform user is working inside a company that is not theirs (show the banner). */
  actingAsPlatform: boolean;
  platformRole: "admin" | "staff" | null;
  platformPermissions: Record<string, boolean>;
  permissions: Permissions;
  companyFeatures: CompanyFeatures;
  /** Set when the user's company cannot be used now (paused, suspended, cancelled, archived). */
  companyBlocked: string | null;
  /** True inside the platform's own CRM. */
  companyIsOperator: boolean;
  /** True inside the demo account (sample data; nothing leaves it). */
  companyIsDemo: boolean;
};

/** Reads the user, their session's chosen company and that company's features. */
export async function loadSessionUser(userId: string, sessionId: string | null, db: Db = getDb()): Promise<SessionUser | null> {
  const [u] = await db.select().from(schema.user).where(eq(schema.user.id, userId));
  if (!u || !u.active) return null;
  const platformRole = u.platformRole === "admin" || u.platformRole === "staff" ? u.platformRole : null;
  let companyId = u.companyId;
  let acting = false;
  if (platformRole && sessionId) {
    const [sess] = await db.select({ c: schema.session.activeCompanyId }).from(schema.session).where(eq(schema.session.id, sessionId));
    if (sess?.c) {
      companyId = sess.c;
      acting = sess.c !== u.companyId;
    }
  }
  let companyName: string | null = null;
  let companyFeatures: CompanyFeatures = {};
  let companyBlocked: string | null = null;
  let companyIsOperator = false;
  let companyIsDemo = false;
  if (companyId) {
    const [c] = await db.select().from(schema.company).where(eq(schema.company.id, companyId));
    if (!c) companyId = null;
    else if (c.status !== "active" && c.status !== "trial" && !platformRole) {
      companyBlocked = c.status;
      companyName = c.name;
      companyId = null;
    }
    else {
      companyName = c.name;
      companyFeatures = released(c.features as CompanyFeatures, c.isOperator, (await getPlatformConfig(db)).rollout);
      companyIsOperator = c.isOperator;
      companyIsDemo = c.isDemo;
    }
  }
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    // A platform user inside a company acts as that company's admin (audited).
    role: acting ? "admin" : u.role,
    locale: u.locale ?? "ar",
    companyId,
    companyName,
    actingAsPlatform: acting,
    platformRole,
    platformPermissions: (u.platformPermissions ?? {}) as Record<string, boolean>,
    permissions: (u.permissions ?? {}) as Permissions,
    companyFeatures,
    companyBlocked,
    companyIsOperator,
    companyIsDemo,
  };
}

/** The actor for data access: always one company, with the "sees all contacts" switch. */
export function actorOf(u: SessionUser): Actor {
  if (!u.companyId) throw new Error("no company selected");
  return {
    kind: "user",
    userId: u.id,
    role: u.role,
    companyId: u.companyId,
    seeAll: hasExtra(u, u.companyFeatures, "contacts", "see_all"),
    teamTasks: hasExtra(u, u.companyFeatures, "tasks", "team"),
    allChats: hasExtra(u, u.companyFeatures, "inbox", "all_chats"),
  };
}

