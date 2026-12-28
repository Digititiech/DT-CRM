import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { sha256 } from "@/lib/crypto/seal";
import { sendMail } from "./mailer";
import { inviteEmail, passwordChangedEmail, resetEmail } from "./templates";

export const LINK_HOURS = { invite: 48, reset: 2 } as const;
export type LinkPurpose = keyof typeof LINK_HOURS;

export const baseUrl = () => (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");

/**
 * These run outside a user's RLS context on purpose (no company set), like the
 * sign-in path: they only touch the one user named, found by id or email.
 */
async function userById(db: Db, id: string) {
  const [u] = await db
    .select({ id: s.user.id, name: s.user.name, email: s.user.email, locale: s.user.locale, active: s.user.active, companyId: s.user.companyId, loginUserId: s.user.loginUserId })
    .from(s.user)
    .where(eq(s.user.id, id));
  return u;
}

async function companyName(db: Db, id: string | null) {
  if (!id) return "DT-CRM";
  const [c] = await db.select({ name: s.company.name }).from(s.company).where(eq(s.company.id, id));
  return c?.name ?? "DT-CRM";
}

/** Makes a one-time link; older unused links of the same user stop working. */
export async function issueLink(userId: string, purpose: LinkPurpose, db: Db = getDb()) {
  const token = randomBytes(32).toString("base64url");
  await db.update(s.passwordToken).set({ usedAt: new Date() }).where(and(eq(s.passwordToken.userId, userId), isNull(s.passwordToken.usedAt)));
  await db.insert(s.passwordToken).values({ tokenHash: sha256(token), userId, purpose, expiresAt: new Date(Date.now() + LINK_HOURS[purpose] * 3600e3) });
  return { token, url: `${baseUrl()}/password/${token}` };
}

/** Invite email with a set-password link. Returns how the send went. A shared person's link sets their one password. */
export async function sendInvite(userId: string, db: Db = getDb()) {
  const u = await userById(db, userId);
  if (!u) throw new Error("user not found");
  const { url } = await issueLink(u.loginUserId ?? u.id, "invite", db);
  const m = inviteEmail({ lang: u.locale, name: u.name, company: await companyName(db, u.companyId), url, hours: LINK_HOURS.invite, email: u.email });
  return sendMail({ to: u.email, ...m, kind: "invite", companyId: u.companyId }, { db });
}

/** "Forgot password": only for active accounts, and silent about unknown emails. */
export async function requestReset(email: string, db: Db = getDb()) {
  const [u] = await db.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.email, email.trim().toLowerCase()), eq(s.user.active, true), isNull(s.user.loginUserId)));
  if (!u) return;
  const recent = await db
    .select({ t: s.passwordToken.tokenHash })
    .from(s.passwordToken)
    .where(and(eq(s.passwordToken.userId, u.id), gt(s.passwordToken.createdAt, new Date(Date.now() - 60e3))));
  if (recent.length) return; // one email a minute at most
  await sendReset(u.id, db);
}

/** The reset email itself (also sent by the platform admin for someone). */
export async function sendReset(userId: string, db: Db = getDb()) {
  const full = await userById(db, userId);
  if (!full) throw new Error("user not found");
  const { url } = await issueLink(full.id, "reset", db);
  return sendMail({ to: full.email, ...resetEmail({ lang: full.locale, name: full.name, url, hours: LINK_HOURS.reset }), kind: "reset", companyId: full.companyId }, { db });
}

export async function checkLink(token: string, db: Db = getDb()) {
  const [t] = await db
    .select()
    .from(s.passwordToken)
    .where(and(eq(s.passwordToken.tokenHash, sha256(token)), isNull(s.passwordToken.usedAt), gt(s.passwordToken.expiresAt, new Date())));
  if (!t) return null;
  const u = await userById(db, t.userId);
  return u ? { purpose: t.purpose as LinkPurpose, name: u.name, email: u.email } : null;
}

/**
 * Sets the password from a link: creates the sign-in record if missing, switches
 * an invited user on, signs out every other session, and tells the user by email.
 */
export async function useLink(token: string, password: string, db: Db = getDb()) {
  if (password.length < 10) throw new Error("password must be at least 10 characters");
  const hash = await hashPassword(password);
  const userId = await db.transaction(async (tx) => {
    const used = await tx
      .update(s.passwordToken)
      .set({ usedAt: new Date() })
      .where(and(eq(s.passwordToken.tokenHash, sha256(token)), isNull(s.passwordToken.usedAt), gt(s.passwordToken.expiresAt, new Date())))
      .returning({ userId: s.passwordToken.userId, purpose: s.passwordToken.purpose });
    if (!used.length) throw new Error("link expired or already used");
    const { userId, purpose } = used[0];
    const upd = await tx
      .update(s.account)
      .set({ password: hash, updatedAt: new Date() })
      .where(and(eq(s.account.userId, userId), eq(s.account.providerId, "credential")))
      .returning({ id: s.account.id });
    if (!upd.length) await tx.insert(s.account).values({ id: randomUUID(), accountId: userId, providerId: "credential", userId, password: hash });
    if (purpose === "invite") await tx.update(s.user).set({ active: true, updatedAt: new Date() }).where(eq(s.user.id, userId));
    await tx.delete(s.session).where(eq(s.session.userId, userId));
    return userId;
  });
  const u = await userById(db, userId);
  await sendMail({ to: u.email, ...passwordChangedEmail({ lang: u.locale, name: u.name, by: "self", url: `${baseUrl()}/login` }), kind: "password.changed", companyId: u.companyId }, { db });
  return { email: u.email };
}

/** After an admin changes someone's password. */
export async function notifyPasswordChangedByAdmin(userId: string, db: Db = getDb()) {
  const u = await userById(db, userId);
  if (!u) return;
  await sendMail({ to: u.email, ...passwordChangedEmail({ lang: u.locale, name: u.name, by: "admin", url: `${baseUrl()}/login` }), kind: "password.changed", companyId: u.companyId }, { db });
}
