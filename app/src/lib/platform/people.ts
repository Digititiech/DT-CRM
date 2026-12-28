/**
 * Everyone who can sign in, whichever company they are in (platform admin only).
 *
 * A person in one company is one "user" row, as always. When the platform admin puts them in a second
 * company, the sign-in part moves to a row of its own (company_id null) and each company keeps its own
 * employee row pointing to it (login_user_id). Companies therefore never share a row: each sees only its
 * own employee, with the role, permissions and numbers it gave, and RLS works exactly as before.
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { getDb, withActor, withSystem, type Actor, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { createUser } from "@/lib/admin/users";
import { sendMail } from "@/lib/mail/mailer";
import { baseUrl, notifyPasswordChangedByAdmin, sendInvite } from "@/lib/mail/password-links";
import { addedToCompanyEmail } from "@/lib/mail/templates";
import { HOUSE_PRESETS, PRESETS, sanitizePermissions, type Permissions } from "@/lib/permissions/features";
import { assertWithinLimit } from "./plans";
import { canPlatform, cleanPerms, inviteStaff, type PlatformActor } from "./staff";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const digits = (v?: string) => v?.replace(/\D/g, "") || null;
const allowed = (by: PlatformActor) => {
  if (!canPlatform(by, "staff")) throw new Error("forbidden");
};

/** The platform admin acting inside one company, for the same services the company's own admin uses. */
export function actorIn(by: PlatformActor, companyId: string): Actor {
  allowed(by);
  return { kind: "user", userId: by.id, role: "admin", companyId };
}

/** Platform log (audit_log rows whose action starts with "platform."), kept in the company concerned. */
async function log(by: PlatformActor, companyId: string | null, action: string, userId: string, data: Record<string, unknown>, db: Db) {
  const id = companyId ?? (await db.select({ id: s.company.id }).from(s.company).where(eq(s.company.isOperator, true)))[0]?.id;
  if (id) await withSystem(id, (tx) => tx.insert(s.auditLog).values({ actorUserId: by.id, entity: "user", entityId: userId, action: `platform.${action}`, data }), db);
}

/* ---------------- reading ---------------- */

export type PeopleFilter = { q?: string; company?: string; type?: "platform" | "company" | "multi"; role?: "admin" | "agent"; status?: "active" | "inactive" | "invited"; page?: number };
export type PersonRow = {
  id: string; name: string; email: string; phone: string | null; platform_role: "admin" | "staff" | null; active: boolean; has_login: boolean; two_factor: boolean;
  last_login: Date | null; total: number;
  seats: { id: string; company_id: string; company: string; status: string; role: "admin" | "manager" | "agent"; active: boolean }[];
};
export const PEOPLE_PAGE = 50;

/** Every account, with the companies each works in. The demo account's invented staff are left out. */
export async function listPeople(by: PlatformActor, f: PeopleFilter = {}, db: Db = getDb()): Promise<PersonRow[]> {
  allowed(by);
  const q = f.q?.trim().toLowerCase();
  const like = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const phone = q ? q.replace(/\D/g, "") : "";
  const where = [sql`u.login_user_id IS NULL`, sql`(u.company_id IS NULL OR NOT coalesce(hc.is_demo, false))`, sql`(u.company_id IS NOT NULL OR u.platform_role IS NOT NULL OR st.n > 0)`];
  if (like) where.push(sql`(lower(u.name) LIKE ${like} OR lower(u.email) LIKE ${like} OR EXISTS (SELECT 1 FROM jsonb_array_elements(st.list) x WHERE lower(x->>'name') LIKE ${like})${phone.length >= 4 ? sql` OR u.phone LIKE ${`%${phone}%`}` : sql``})`);
  if (f.company) where.push(sql`EXISTS (SELECT 1 FROM jsonb_array_elements(st.list) x WHERE x->>'company_id' = ${f.company})`);
  if (f.type === "platform") where.push(sql`u.platform_role IS NOT NULL`);
  if (f.type === "company") where.push(sql`st.n > 0`);
  if (f.type === "multi") where.push(sql`st.n > 1`);
  if (f.role) where.push(sql`EXISTS (SELECT 1 FROM jsonb_array_elements(st.list) x WHERE ${f.role === "agent" ? sql`x->>'role' = 'agent'` : sql`x->>'role' <> 'agent'`})`);
  const works = sql`(u.active AND (st.n = 0 OR st.on_n > 0))`;
  if (f.status === "active") where.push(sql`${works} AND acc.has`);
  if (f.status === "inactive") where.push(sql`NOT ${works} AND acc.has`);
  if (f.status === "invited") where.push(sql`NOT acc.has`);
  const r = await db.execute<PersonRow>(sql`
    SELECT u.id, u.name, u.email, u.phone, u.platform_role, ${works} AS active, acc.has AS has_login, u.two_factor_enabled AS two_factor,
           (SELECT max(se.created_at) FROM session se WHERE se.user_id = u.id) AS last_login, st.list AS seats, count(*) OVER ()::int AS total
    FROM "user" u
    LEFT JOIN company hc ON hc.id = u.company_id
    CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM account a WHERE a.user_id = u.id) AS has) acc
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS n, count(*) FILTER (WHERE e.active)::int AS on_n,
             coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'company_id', c.id, 'company', c.name, 'status', c.status, 'role', e.role, 'active', e.active, 'name', e.name) ORDER BY e.created_at), '[]'::jsonb) AS list
      FROM "user" e JOIN company c ON c.id = e.company_id WHERE e.id = u.id OR e.login_user_id = u.id
    ) st
    WHERE ${sql.join(where, sql` AND `)}
    ORDER BY u.platform_role IS NULL, lower(u.name), u.id
    LIMIT ${PEOPLE_PAGE} OFFSET ${Math.max(0, (f.page ?? 1) - 1) * PEOPLE_PAGE}`);
  return r.rows;
}

/** One person by their sign-in id or any of their employee ids. */
export async function getPerson(by: PlatformActor, id: string, db: Db = getDb()) {
  allowed(by);
  const [any] = await db.select({ id: s.user.id, login: s.user.loginUserId }).from(s.user).where(eq(s.user.id, id));
  if (!any) return null;
  const loginId = any.login ?? any.id;
  const [login] = await db.select().from(s.user).where(eq(s.user.id, loginId));
  const seats = await db
    .select({ row: s.user, companyId: s.company.id, company: s.company.name, status: s.company.status, isOperator: s.company.isOperator, isDemo: s.company.isDemo, features: s.company.features })
    .from(s.user)
    .innerJoin(s.company, eq(s.company.id, s.user.companyId))
    .where(sql`${s.user.id} = ${loginId} OR ${s.user.loginUserId} = ${loginId}`)
    .orderBy(asc(s.user.createdAt));
  if (seats.some((x) => x.isDemo)) return null;
  const [acc] = await db.select({ id: s.account.id }).from(s.account).where(eq(s.account.userId, loginId)).limit(1);
  const sessions = await db.select({ at: s.session.createdAt, agent: s.session.userAgent, ip: s.session.ipAddress }).from(s.session).where(and(eq(s.session.userId, loginId), sql`${s.session.expiresAt} > now()`)).orderBy(sql`${s.session.createdAt} desc`);
  return { login, seats, hasLogin: !!acc, sessions };
}
async function mustPerson(by: PlatformActor, id: string, db: Db) {
  const p = await getPerson(by, id, db);
  if (!p) throw new Error("user not found");
  return p;
}

/* ---------------- sign-in row ---------------- */

const moveSignIn = async (tx: Tx, from: string, to: string) => {
  await tx.update(s.account).set({ userId: to, accountId: to }).where(and(eq(s.account.userId, from), eq(s.account.providerId, "credential")));
  await tx.update(s.account).set({ userId: to }).where(eq(s.account.userId, from));
  await tx.update(s.session).set({ userId: to }).where(eq(s.session.userId, from));
  await tx.update(s.passwordToken).set({ userId: to }).where(eq(s.passwordToken.userId, from));
  await tx.update(s.twoFactor).set({ userId: to }).where(eq(s.twoFactor.userId, from));
};

/** Gives a one-company person a sign-in row of their own. Their open sessions carry on in the same company. */
async function separateLogin(tx: Tx, userId: string): Promise<string> {
  const [u] = await tx.select().from(s.user).where(eq(s.user.id, userId)).for("update");
  if (!u) throw new Error("user not found");
  if (u.loginUserId) return u.loginUserId;
  if (!u.companyId) return u.id; // platform team: already a sign-in row
  const [acc] = await tx.select({ id: s.account.id }).from(s.account).where(eq(s.account.userId, u.id)).limit(1);
  const id = randomUUID();
  // The email index allows one sign-in row per address, so the old row steps aside for a moment.
  await tx.update(s.user).set({ email: `${id}@moving.invalid` }).where(eq(s.user.id, u.id));
  await tx.insert(s.user).values({
    id, name: u.name, email: u.email, emailVerified: true, phone: u.phone, locale: u.locale, role: "agent", companyId: null, lastCompanyId: u.companyId,
    platformRole: u.platformRole, platformPermissions: u.platformPermissions, twoFactorEnabled: u.twoFactorEnabled,
    active: !!acc, // someone who never set a password is still invited
  });
  await moveSignIn(tx, u.id, id);
  await tx.update(s.session).set({ activeCompanyId: u.companyId }).where(and(eq(s.session.userId, id), isNull(s.session.activeCompanyId)));
  await tx.update(s.user).set({ loginUserId: id, email: u.email, platformRole: null, platformPermissions: {}, twoFactorEnabled: false, active: acc ? u.active : true }).where(eq(s.user.id, u.id));
  return id;
}

/**
 * After someone leaves a company: with one company left they become an ordinary one-row employee again
 * (so that company's admin manages them fully); with none, the unused sign-in row goes.
 */
export async function settleLogin(loginId: string, db: Db = getDb()) {
  await db.transaction(async (tx) => {
    const [login] = await tx.select().from(s.user).where(eq(s.user.id, loginId)).for("update");
    if (!login || login.companyId || login.platformRole) return;
    const seats = await tx.select().from(s.user).where(eq(s.user.loginUserId, loginId));
    if (seats.length > 1) return;
    if (seats.length === 1) {
      const seat = seats[0];
      await tx.update(s.user).set({ email: `${loginId}@moving.invalid` }).where(eq(s.user.id, loginId));
      await tx.update(s.user).set({ loginUserId: null, email: login.email, active: seat.active && login.active, twoFactorEnabled: login.twoFactorEnabled }).where(eq(s.user.id, seat.id));
      await moveSignIn(tx, loginId, seat.id);
      await tx.update(s.session).set({ activeCompanyId: null }).where(eq(s.session.userId, seat.id));
    }
    await tx.delete(s.user).where(eq(s.user.id, loginId));
  });
}

/* ---------------- companies of a person ---------------- */

const presetOf = (key?: string): Permissions => (key && { ...PRESETS, ...HOUSE_PRESETS }[key]) || {};

async function assertCompanyTakes(companyId: string, db: Db) {
  const [c] = await db.select().from(s.company).where(eq(s.company.id, companyId));
  if (!c) throw new Error("company not found");
  if (c.isDemo) throw new Error("لا يُضاف موظفون إلى الحساب التجريبي.");
  if (c.status === "archived") throw new Error(`شركة ${c.name} محذوفة. استعدها أولاً.`);
  await withSystem(companyId, (tx) => assertWithinLimit(tx, companyId, "users"), db).catch((e: Error) => {
    throw new Error(e.message.startsWith("limit reached") ? `بلغت شركة ${c.name} حد الموظفين في باقتها.` : e.message);
  });
  return c;
}

export type Assignment = { companyId: string; role: "admin" | "agent"; preset?: string };

/** Adds a person to one more company, with the role and permissions given there only. */
export async function assignCompany(by: PlatformActor, id: string, v: Assignment, db: Db = getDb(), opts: { notify?: boolean } = {}) {
  const p = await mustPerson(by, id, db);
  if (p.seats.some((x) => x.companyId === v.companyId)) throw new Error("هذا الموظف مضاف إلى هذه الشركة من قبل.");
  const c = await assertCompanyTakes(v.companyId, db);
  const seatId = randomUUID();
  await db.transaction(async (tx) => {
    const loginId = await separateLogin(tx, p.login.id);
    const [login] = await tx.select().from(s.user).where(eq(s.user.id, loginId));
    await tx.insert(s.user).values({
      id: seatId, name: login.name, email: login.email, emailVerified: true, phone: login.phone, locale: login.locale, role: v.role, companyId: v.companyId,
      loginUserId: loginId, permissions: v.role === "agent" ? sanitizePermissions(presetOf(v.preset)) : {}, active: true,
    });
  });
  await log(by, v.companyId, "user_assigned", seatId, { name: p.login.name, email: p.login.email, role: v.role }, db);
  if (opts.notify !== false && p.hasLogin && p.login.active)
    await sendMail({ to: p.login.email, ...addedToCompanyEmail({ lang: p.login.locale, name: p.login.name, company: c.name, url: `${baseUrl()}/login` }), kind: "invite", companyId: v.companyId }, { db }).catch(() => null);
  return seatId;
}

export type NewPerson = { name: string; email: string; phone?: string; password?: string; platform?: { role: "admin" | "staff"; perms: Record<string, unknown> }; companies: Assignment[] };

/** Adds someone to the platform team, to one company, or to several at once. Without a password they get an invitation. */
export async function createPerson(by: PlatformActor, v: NewPerson, db: Db = getDb()) {
  allowed(by);
  const name = v.name.trim();
  const email = v.email.trim().toLowerCase();
  if (!name) throw new Error("name required");
  if (!EMAIL.test(email)) throw new Error("invalid email");
  const companies = v.companies.filter((c, i, all) => all.findIndex((x) => x.companyId === c.companyId) === i);
  if (!v.platform && !companies.length) throw new Error("اختر شركة واحدة على الأقل، أو أضفه إلى فريق المنصة.");
  if (v.password && v.password.length < 10) throw new Error("password must be at least 10 characters");
  const [taken] = await db.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, email)).limit(1);
  if (taken) throw new Error("هذا البريد له حساب. افتح صفحته من القائمة وأضف له الشركة من هناك.");
  for (const c of companies) await assertCompanyTakes(c.companyId, db);
  let id: string;
  let rest = companies;
  if (v.platform) {
    id = (await inviteStaff(by, { name, email, role: v.platform.role, perms: v.platform.perms }, db)).id;
    if (v.phone) await db.update(s.user).set({ phone: digits(v.phone) }).where(eq(s.user.id, id));
    if (v.password) await setPassword(id, v.password, db);
  } else {
    const [first, ...others] = companies;
    id = await createUser(actorIn(by, first.companyId), { name, email, role: first.role, phone: v.phone, password: v.password });
    if (first.role === "agent" && first.preset) await withActor(actorIn(by, first.companyId), (tx) => tx.update(s.user).set({ permissions: sanitizePermissions(presetOf(first.preset)) }).where(eq(s.user.id, id)));
    await log(by, first.companyId, "user_created", id, { name, email, role: first.role }, db);
    rest = others;
  }
  for (const c of rest) await assignCompany(by, id, c, db, { notify: false });
  if (v.platform) await log(by, null, "user_created", id, { name, email, platform: v.platform.role }, db);
  return (await mustPerson(by, id, db)).login.id;
}

/** Out of one company (its work must be handed over first). Someone with nowhere else to work is deleted with it. */
export async function removeFromCompany(by: PlatformActor, id: string, companyId: string, word: string, db: Db = getDb()) {
  const seat = (await mustPerson(by, id, db)).seats.find((x) => x.companyId === companyId);
  if (!seat) throw new Error("user not found");
  const { deleteEmployee } = await import("@/lib/delete/service");
  await deleteEmployee(actorIn(by, companyId), seat.row.id, word);
  await log(by, companyId, "user_removed", seat.row.id, { name: seat.row.name, email: seat.row.email }, db);
}

/* ---------------- managing the account ---------------- */

/** Name, phone, email and the main switch. They apply in every company the person works in. */
export async function updatePerson(by: PlatformActor, id: string, v: { name: string; email: string; phone?: string; active: boolean }, db: Db = getDb()) {
  const p = await mustPerson(by, id, db);
  const loginId = p.login.id;
  const name = v.name.trim();
  const email = v.email.trim().toLowerCase();
  if (!name) throw new Error("name required");
  if (!EMAIL.test(email)) throw new Error("invalid email");
  if (loginId === by.id && !v.active) throw new Error("لا يمكنك تعطيل حسابك.");
  const mine = new Set([loginId, ...p.seats.map((x) => x.row.id)]);
  const taken = await db.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, email));
  if (taken.some((x) => !mine.has(x.id))) throw new Error("this email already has an account");
  const phone = digits(v.phone);
  await db.transaction(async (tx) => {
    await tx.update(s.user).set({ name, email, phone, updatedAt: new Date(), ...(p.hasLogin || !v.active ? { active: v.active } : {}) }).where(eq(s.user.id, loginId));
    const others = p.seats.map((x) => x.row.id).filter((x) => x !== loginId);
    if (others.length) await tx.update(s.user).set({ name, email, phone, updatedAt: new Date() }).where(inArray(s.user.id, others));
    if (!v.active || email !== p.login.email) await tx.delete(s.session).where(eq(s.session.userId, loginId));
  });
  await log(by, p.seats[0]?.companyId ?? null, "user_updated", loginId, { name, email, active: v.active }, db);
}

async function setPassword(loginId: string, password: string, db: Db) {
  if (password.length < 10) throw new Error("password must be at least 10 characters");
  const hash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const r = await tx.update(s.account).set({ password: hash, updatedAt: new Date() }).where(and(eq(s.account.userId, loginId), eq(s.account.providerId, "credential"))).returning({ id: s.account.id });
    if (!r.length) {
      await tx.insert(s.account).values({ id: randomUUID(), accountId: loginId, providerId: "credential", userId: loginId, password: hash });
      await tx.update(s.user).set({ active: true, updatedAt: new Date() }).where(eq(s.user.id, loginId)); // the first password switches an invited person on
    }
    await tx.delete(s.session).where(eq(s.session.userId, loginId));
  });
}

export async function resetPersonPassword(by: PlatformActor, id: string, password: string, db: Db = getDb()) {
  const p = await mustPerson(by, id, db);
  await setPassword(p.login.id, password, db);
  await db.update(s.passwordToken).set({ usedAt: new Date() }).where(and(eq(s.passwordToken.userId, p.login.id), isNull(s.passwordToken.usedAt)));
  await log(by, p.seats[0]?.companyId ?? null, "user_password", p.login.id, { email: p.login.email }, db);
  await notifyPasswordChangedByAdmin(p.login.id, db).catch(() => null);
}

/** Emails a link to choose a password: the invitation for someone new, a reset for everyone else. */
export async function sendPersonLink(by: PlatformActor, id: string, db: Db = getDb()) {
  const p = await mustPerson(by, id, db);
  if (p.hasLogin && !p.login.active) throw new Error("الحساب معطّل. فعّله أولاً.");
  const r = p.hasLogin ? await (await import("@/lib/mail/password-links")).sendReset(p.login.id, db) : await sendInvite(p.seats.length === 1 ? p.seats[0].row.id : p.login.id, db);
  if (r !== "sent") throw new Error(r === "skipped" ? "email is not set up yet" : "the email could not be sent");
  await log(by, p.seats[0]?.companyId ?? null, "user_link", p.login.id, { email: p.login.email }, db);
}

export async function signOutPerson(by: PlatformActor, id: string, db: Db = getDb()) {
  const p = await mustPerson(by, id, db);
  await db.delete(s.session).where(eq(s.session.userId, p.login.id));
  await log(by, p.seats[0]?.companyId ?? null, "user_signed_out", p.login.id, {}, db);
}

/** For someone who lost both the phone and the backup codes. */
export async function clearTwoFactor(by: PlatformActor, id: string, db: Db = getDb()) {
  const p = await mustPerson(by, id, db);
  await db.transaction(async (tx) => {
    await tx.delete(s.twoFactor).where(eq(s.twoFactor.userId, p.login.id));
    await tx.update(s.user).set({ twoFactorEnabled: false }).where(eq(s.user.id, p.login.id));
    await tx.delete(s.session).where(eq(s.session.userId, p.login.id));
  });
  await log(by, p.seats[0]?.companyId ?? null, "user_2fa_off", p.login.id, { email: p.login.email }, db);
}

/** Who may hold platform access: the platform team and employees of the platform's own CRM, never plain subscriber staff. */
export const mayHoldPlatform = (p: { login: { platformRole: string | null }; seats: { isOperator: boolean }[] }) => !!p.login.platformRole || !p.seats.length || p.seats.some((x) => x.isOperator);

export async function setPlatformAccess(by: PlatformActor, id: string, v: { role: "none" | "staff" | "admin"; perms: Record<string, unknown> }, db: Db = getDb()) {
  const p = await mustPerson(by, id, db);
  if (p.login.id === by.id) throw new Error("لا يمكنك تغيير صلاحيتك على المنصة بنفسك.");
  if (!mayHoldPlatform(p)) throw new Error("صلاحية المنصة لفريق المنصة وموظفي CRM المنصة فقط.");
  if (v.role === "none" && !p.seats.length) throw new Error("ليس له مكان آخر يعمل فيه. عطّل حسابه بدلاً من ذلك.");
  await db.transaction(async (tx) => {
    await tx.update(s.user).set({ platformRole: v.role === "none" ? null : v.role, platformPermissions: v.role === "staff" ? cleanPerms(v.perms) : {}, updatedAt: new Date() }).where(eq(s.user.id, p.login.id));
    if (v.role === "none") await tx.update(s.session).set({ activeCompanyId: null }).where(eq(s.session.userId, p.login.id));
  });
  await log(by, p.seats[0]?.companyId ?? null, "user_platform_role", p.login.id, { role: v.role }, db);
  if (v.role === "none" && !p.login.companyId) await settleLogin(p.login.id, db);
}
