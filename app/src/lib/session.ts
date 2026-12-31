/** The signed-in user's company, role and permissions (no sign-in service imports, so it is testable). */
import { released, rolloutNow } from "@/lib/platform/rollout";
import { and, asc, eq } from "drizzle-orm";
import { getDb, type Actor, type Db } from "@/db/client";
import * as schema from "@/db/schema";
import { hasExtra, type CompanyFeatures, type Permissions } from "@/lib/permissions/features";

/** A company the signed-in person works in, for the switcher at the top of the page. */
export type MyCompany = { id: string; name: string };

export type SessionUser = {
  /** The person inside the current company: someone in several companies has one id in each. */
  id: string;
  /** The account that signed in (password, sessions, platform access). Same as id for most people. */
  loginId: string;
  /** Companies this person can switch between (only when there is more than one). */
  companies: MyCompany[];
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

const usable = (status: string) => status === "active" || status === "trial";

/** The employee rows of a shared person that work now or are only blocked by their company's status. */
export async function seatsOf(loginId: string, db: Db = getDb()) {
  const rows = await db
    .select({ row: schema.user, companyId: schema.company.id, name: schema.company.name, status: schema.company.status })
    .from(schema.user)
    .innerJoin(schema.company, eq(schema.company.id, schema.user.companyId))
    .where(and(eq(schema.user.loginUserId, loginId), eq(schema.user.active, true)))
    .orderBy(asc(schema.user.createdAt));
  return rows.map((r) => ({ ...r, usable: usable(r.status) }));
}

/** Reads the user, their session's chosen company and that company's features. */
export async function loadSessionUser(userId: string, sessionId: string | null, db: Db = getDb()): Promise<SessionUser | null> {
  const [login] = await db.select().from(schema.user).where(eq(schema.user.id, userId));
  if (!login || !login.active || login.loginUserId) return null;
  const platformRole = login.platformRole === "admin" || login.platformRole === "staff" ? login.platformRole : null;
  // Only a sign-in row without a company of its own can have employee rows.
  const seats = login.companyId ? [] : await seatsOf(login.id, db);
  let u = login;
  let companyId = login.companyId;
  let acting = false;
  let blockedSeat: (typeof seats)[number] | undefined;
  const chosen = sessionId && (platformRole || seats.length) ? (await db.select({ c: schema.session.activeCompanyId }).from(schema.session).where(eq(schema.session.id, sessionId)))[0]?.c : null;
  if (seats.length) {
    const open = seats.filter((x) => x.usable);
    const seat = open.find((x) => x.companyId === chosen) ?? (chosen && platformRole ? undefined : (open.find((x) => x.companyId === login.lastCompanyId) ?? open[0]));
    if (seat) {
      u = seat.row;
      companyId = seat.companyId;
      if (sessionId && chosen !== seat.companyId) await db.update(schema.session).set({ activeCompanyId: seat.companyId }).where(eq(schema.session.id, sessionId));
    } else blockedSeat = seats[0];
  } else if (!login.companyId && !platformRole) return null; // no company left to work in
  if (platformRole && chosen && companyId !== chosen) {
    companyId = chosen;
    acting = true;
  }
  let companyName: string | null = null;
  let companyFeatures: CompanyFeatures = {};
  let companyBlocked: string | null = null;
  let companyIsOperator = false;
  let companyIsDemo = false;
  if (companyId) {
    const [c] = await db.select().from(schema.company).where(eq(schema.company.id, companyId));
    if (!c) companyId = null;
    else if (!usable(c.status) && !platformRole) {
      companyBlocked = c.status;
      companyName = c.name;
      companyId = null;
    }
    else {
      companyName = c.name;
      companyFeatures = released(c.features as CompanyFeatures, c.isOperator, await rolloutNow(db));
      companyIsOperator = c.isOperator;
      companyIsDemo = c.isDemo;
    }
  } else if (blockedSeat && !platformRole) {
    companyBlocked = blockedSeat.status;
    companyName = blockedSeat.name;
  }
  const mine = seats.filter((x) => x.usable).map((x) => ({ id: x.companyId, name: x.name }));
  return {
    id: u.id,
    loginId: login.id,
    // A platform user visiting another company still sees the way back to their own.
    companies: mine.length > 1 || (acting && mine.length) ? mine : [],
    name: u.name,
    email: u.email,
    // A platform user inside a company acts as that company's admin (audited).
    role: acting ? "admin" : u.role,
    locale: login.locale ?? "ar",
    companyId,
    companyName,
    actingAsPlatform: acting,
    platformRole,
    platformPermissions: (login.platformPermissions ?? {}) as Record<string, boolean>,
    permissions: (u.permissions ?? {}) as Permissions,
    companyFeatures,
    companyBlocked,
    companyIsOperator,
    companyIsDemo,
  };
}

/** Someone who works in several companies opens another of theirs. Never one they are not in. */
export async function switchMyCompany(loginId: string, sessionId: string, companyId: string, db: Db = getDb()) {
  const seat = (await seatsOf(loginId, db)).find((x) => x.companyId === companyId && x.usable);
  if (!seat) throw new Error("forbidden");
  const r = await db.update(schema.session).set({ activeCompanyId: companyId }).where(and(eq(schema.session.id, sessionId), eq(schema.session.userId, loginId))).returning({ id: schema.session.id });
  if (!r.length) throw new Error("forbidden");
  await db.update(schema.user).set({ lastCompanyId: companyId }).where(eq(schema.user.id, loginId));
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
    fin: hasExtra(u, u.companyFeatures, "finance", "reports") ? "all" : hasExtra(u, u.companyFeatures, "finance", "expenses") ? "expenses" : undefined,
  };
}

