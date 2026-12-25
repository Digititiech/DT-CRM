import { eq } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { messaging, webhookSecret, webhookUrl } from "@/lib/messaging";
import { assertWithinLimit } from "@/lib/platform/plans";

export function normalisePhone(input: string): string {
  const d = input.replace(/\D/g, "").replace(/^00/, "");
  if (d.length < 8 || d.length > 15) throw new Error("invalid phone");
  return d;
}

export async function createNumber(actor: Actor, v: { phone?: string | null; label: string; type: "sales" | "customer_service" | "promotion"; ownerUserId: string | null; handlers: string[] }) {
  return withActor(actor, async (tx) => {
    await assertWithinLimit(tx, actor.companyId, "numbers");
    const [n] = await tx
      .insert(s.whatsappNumber)
      .values({ phone: v.phone?.trim() ? normalisePhone(v.phone) : null, label: v.label.trim(), type: v.type, ownerUserId: v.ownerUserId })
      .returning();
    if (v.handlers.length) await tx.insert(s.numberHandler).values(v.handlers.map((userId) => ({ numberId: n.id, userId })));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "whatsapp_number", entityId: n.id, action: "created", data: v });
    return n;
  });
}

export async function updateNumber(actor: Actor, id: string, v: { label: string; type: "sales" | "customer_service" | "promotion"; ownerUserId: string | null; handlers: string[] }) {
  return withActor(actor, async (tx) => {
    await tx.update(s.whatsappNumber).set({ label: v.label.trim(), type: v.type, ownerUserId: v.ownerUserId }).where(eq(s.whatsappNumber.id, id));
    await tx.delete(s.numberHandler).where(eq(s.numberHandler.numberId, id));
    if (v.handlers.length) await tx.insert(s.numberHandler).values(v.handlers.map((userId) => ({ numberId: id, userId })));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "whatsapp_number", entityId: id, action: "updated", data: v });
  });
}

/** Creates the provider device (once) and returns a fresh QR to scan. */
export async function startLinking(actor: Actor, id: string) {
  const n = await withActor(actor, async (tx) => (await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, id)))[0]);
  if (!n) throw new Error("not found");
  if (n.status === "archive") throw new Error("the GoHighLevel history record can't be linked; add a number instead");
  if (!n.deviceId) {
    await messaging().createDevice(n.id, { url: webhookUrl(), secret: webhookSecret() });
    await withActor(actor, (tx) => tx.update(s.whatsappNumber).set({ deviceId: n.id, status: "connecting" }).where(eq(s.whatsappNumber.id, id)));
  }
  return messaging().getLoginQr(n.deviceId ?? n.id);
}

/**
 * Stores the phone WhatsApp reports for a linked number, so nobody types it.
 * Refused (and logged) if another number already holds that phone.
 */
export async function recordLinkedPhone(tx: Parameters<Parameters<typeof withActor>[1]>[0], numberId: string, phone: string) {
  const [me] = await tx.select({ status: s.whatsappNumber.status, phone: s.whatsappNumber.phone }).from(s.whatsappNumber).where(eq(s.whatsappNumber.id, numberId));
  if (!me || me.status === "archive" || me.phone === "000000000000") return false; // the history record keeps its marker
  const [other] = await tx.select({ id: s.whatsappNumber.id }).from(s.whatsappNumber).where(eq(s.whatsappNumber.phone, phone));
  if (other && other.id !== numberId) {
    console.warn("linked phone already used by another number", numberId);
    return false;
  }
  await tx.update(s.whatsappNumber).set({ phone }).where(eq(s.whatsappNumber.id, numberId));
  return true;
}

/** Reads the provider status and records it. */
export async function refreshStatus(actor: Actor, id: string) {
  const n = await withActor(actor, async (tx) => (await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, id)))[0]);
  if (!n?.deviceId) return "disconnected";
  const st = await messaging().getStatus(n.deviceId);
  const status = st.loggedIn ? "connected" : st.connected ? "connecting" : "disconnected";
  await withActor(actor, (tx) => tx.update(s.whatsappNumber).set({ status, lastStatusAt: new Date() }).where(eq(s.whatsappNumber.id, id)));
  if (st.loggedIn && st.phone && st.phone !== n.phone) await withActor(actor, (tx) => recordLinkedPhone(tx, n.id, st.phone!));
  return status;
}

export async function unlinkNumber(actor: Actor, id: string) {
  const n = await withActor(actor, async (tx) => (await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, id)))[0]);
  if (n?.deviceId) await messaging().deleteDevice(n.deviceId).catch(() => {});
  await withActor(actor, (tx) => tx.update(s.whatsappNumber).set({ deviceId: null, status: "disconnected" }).where(eq(s.whatsappNumber.id, id)));
}
