import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";

export async function createUser(actor: Actor, v: { name: string; email: string; role: "admin" | "manager" | "agent"; password: string; phone?: string }) {
  if (v.password.length < 10) throw new Error("password must be at least 10 characters");
  const id = randomUUID();
  const hash = await hashPassword(v.password);
  return withActor(actor, async (tx) => {
    await tx.insert(s.user).values({ id, name: v.name.trim(), email: v.email.trim().toLowerCase(), role: v.role, emailVerified: true, phone: v.phone?.replace(/\D/g, "") || null });
    await tx.insert(s.account).values({ id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash });
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "user", entityId: id, action: "created", data: { email: v.email, role: v.role } });
    return id;
  });
}

export async function updateUser(actor: Actor, id: string, v: { role: "admin" | "manager" | "agent"; active: boolean; phone?: string }) {
  return withActor(actor, async (tx) => {
    await tx.update(s.user).set({ role: v.role, active: v.active, phone: v.phone?.replace(/\D/g, "") || null, updatedAt: new Date() }).where(eq(s.user.id, id));
    if (!v.active) await tx.delete(s.session).where(eq(s.session.userId, id));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "user", entityId: id, action: "updated", data: v });
  });
}

/**
 * Sets a user's password. Imported users have no sign-in record yet: the first
 * password creates it and switches the user on (they were imported inactive).
 */
export async function resetPassword(actor: Actor, id: string, password: string) {
  if (password.length < 10) throw new Error("password must be at least 10 characters");
  const hash = await hashPassword(password);
  return withActor(actor, async (tx) => {
    const [u] = await tx.select({ id: s.user.id }).from(s.user).where(eq(s.user.id, id));
    if (!u) throw new Error("user not found");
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
}
