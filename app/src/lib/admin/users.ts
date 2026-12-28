import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { getDb, withActor, type Actor } from "@/db/client";
import { mailReady } from "@/lib/mail/mailer";
import { notifyPasswordChangedByAdmin, sendInvite } from "@/lib/mail/password-links";
import * as s from "@/db/schema";
import { assertWithinLimit } from "@/lib/platform/plans";

/**
 * Adds an employee. With a password they can sign in at once; without one they
 * get an invite email with a set-password link and stay off until they use it.
 * Either way they receive an email (never containing a password).
 */
export async function createUser(actor: Actor, v: { name: string; email: string; role: "admin" | "manager" | "agent"; password?: string; phone?: string }) {
  {
    const { isDemoCompany, DEMO_REFUSED } = await import("@/lib/platform/demo");
    if (await isDemoCompany(actor.companyId)) throw new Error(DEMO_REFUSED);
  }
  const invite = !v.password;
  if (!invite && v.password!.length < 10) throw new Error("password must be at least 10 characters");
  if (invite && !(await mailReady())) throw new Error("set a password, or ask the platform admin to set up email so an invite can be sent");
  await withActor(actor, (tx) => assertWithinLimit(tx, actor.companyId, "users"));
  const email = v.email.trim().toLowerCase();
  const [taken] = await getDb().select({ id: s.user.id }).from(s.user).where(eq(s.user.email, email));
  if (taken) throw new Error("this email already has an account");
  const id = randomUUID();
  const hash = invite ? null : await hashPassword(v.password!);
  await withActor(actor, async (tx) => {
    await tx.insert(s.user).values({ id, name: v.name.trim(), email, role: v.role, emailVerified: true, active: !invite, phone: v.phone?.replace(/\D/g, "") || null });
    if (hash) await tx.insert(s.account).values({ id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash });
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "user", entityId: id, action: "created", data: { email, role: v.role, invite } });
  });
  await sendInvite(id).catch(() => null);
  return id;
}

/**
 * Email, password and access of a person who also works elsewhere on the platform (another company, or
 * the platform team) are not one company's to change: whoever sets the password could sign in as them there.
 */
export const MANAGED_BY_PLATFORM = "بريد هذا الموظف وكلمة مروره تديرهما إدارة المنصة. يمكنك تعديل صلاحياته في شركتك فقط.";
const sharedAccount = (u: { loginUserId: string | null; platformRole: string | null }) => !!(u.loginUserId || u.platformRole);

/** An admin re-sends the set-password email (e.g. to employees imported from GoHighLevel). */
export async function inviteUser(actor: Actor, id: string) {
  const ok = await withActor(actor, async (tx) => {
    const [u] = await tx.select({ id: s.user.id }).from(s.user).where(eq(s.user.id, id));
    if (u) await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "user", entityId: id, action: "invited", data: {} });
    return !!u;
  });
  if (!ok) throw new Error("user not found");
  const r = await sendInvite(id);
  if (r !== "sent") throw new Error(r === "skipped" ? "email is not set up yet" : "the email could not be sent");
}

export async function updateUser(actor: Actor, id: string, v: { role: "admin" | "manager" | "agent"; active: boolean; phone?: string; name?: string; email?: string }) {
  const email = v.email?.trim().toLowerCase();
  if (email !== undefined) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("invalid email");
    const taken = await getDb().select({ id: s.user.id }).from(s.user).where(eq(s.user.email, email));
    if (taken.length && !taken.some((x) => x.id === id)) throw new Error("this email already has an account");
  }
  if (v.name !== undefined && !v.name.trim()) throw new Error("name required");
  return withActor(actor, async (tx) => {
    const [before] = await tx.select({ email: s.user.email, active: s.user.active, loginUserId: s.user.loginUserId, platformRole: s.user.platformRole }).from(s.user).where(eq(s.user.id, id));
    if (!before) throw new Error("user not found");
    if (sharedAccount(before) && email !== undefined && email !== before.email) throw new Error(MANAGED_BY_PLATFORM);
    if (before.platformRole && before.active && !v.active) throw new Error(MANAGED_BY_PLATFORM);
    await tx
      .update(s.user)
      .set({
        role: v.role,
        active: v.active,
        phone: v.phone?.replace(/\D/g, "") || null,
        ...(v.name !== undefined ? { name: v.name.trim() } : {}),
        ...(email !== undefined ? { email } : {}),
        updatedAt: new Date(),
      })
      .where(eq(s.user.id, id));
    // A new sign-in email: old sessions end, so the employee signs in with it.
    if (email !== undefined && email !== before.email) await tx.delete(s.session).where(eq(s.session.userId, id));
    if (!v.active) await tx.delete(s.session).where(eq(s.session.userId, id));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "user", entityId: id, action: "updated", data: v });
  });
}

/**
 * Sets a user's password. Imported users have no sign-in record yet: the first
 * password creates it and switches the user on (they were imported inactive).
 */
export async function resetPassword(actor: Actor, id: string, password: string) {
  {
    const { isDemoCompany, DEMO_REFUSED } = await import("@/lib/platform/demo");
    if (await isDemoCompany(actor.companyId)) throw new Error(DEMO_REFUSED);
  }
  if (password.length < 10) throw new Error("password must be at least 10 characters");
  const hash = await hashPassword(password);
  await withActor(actor, async (tx) => {
    const [u] = await tx.select({ id: s.user.id, loginUserId: s.user.loginUserId, platformRole: s.user.platformRole }).from(s.user).where(eq(s.user.id, id));
    if (!u) throw new Error("user not found");
    if (sharedAccount(u)) throw new Error(MANAGED_BY_PLATFORM);
    const updated = await tx
      .update(s.account)
      .set({ password: hash, updatedAt: new Date() })
      .where(and(eq(s.account.userId, id), eq(s.account.providerId, "credential")))
      .returning({ id: s.account.id });
    if (!updated.length) {
      await tx.insert(s.account).values({ id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash });
      await tx.update(s.user).set({ active: true, updatedAt: new Date() }).where(eq(s.user.id, id));
    }
    await tx.delete(s.session).where(eq(s.session.userId, id));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "user", entityId: id, action: updated.length ? "password.reset" : "password.set", data: {} });
  });
  await notifyPasswordChangedByAdmin(id).catch((e) => console.error("password notice failed", e));
}
