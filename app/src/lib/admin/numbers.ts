import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { withActor, type Actor, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { messaging, webhookSecret, webhookUrl } from "@/lib/messaging";
import type { MessagingProvider } from "@/lib/messaging/types";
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
  {
    const { isDemoCompany, DEMO_REFUSED } = await import("@/lib/platform/demo");
    if (await isDemoCompany(actor.companyId)) throw new Error(DEMO_REFUSED);
  }
  if (!n.deviceId) {
    await messaging().createDevice(n.id, { url: webhookUrl(), secret: webhookSecret() });
    await withActor(actor, (tx) => tx.update(s.whatsappNumber).set({ deviceId: n.id, status: "connecting", lastStatusAt: new Date(), linkRefused: null }).where(eq(s.whatsappNumber.id, id)));
  }
  return messaging().getLoginQr(n.deviceId ?? n.id);
}

type Tx = Parameters<Parameters<typeof withActor>[1]>[0];
export type Claim = "ok" | "in_use" | "own";
/**
 * Stores the phone WhatsApp reports for a linked number, so nobody types it. Refused when the phone is linked in another
 * company right now ("in_use": it never says which) or belongs to another number of this one ("own").
 */
export async function claimPhone(tx: Tx, numberId: string, phone: string): Promise<Claim> {
  const [me] = await tx.select({ status: s.whatsappNumber.status }).from(s.whatsappNumber).where(eq(s.whatsappNumber.id, numberId));
  if (!me || me.status === "archive") return "own"; // the history record keeps its marker
  const r = (await tx.execute<{ r: string }>(sql`SELECT app.claim_phone(${numberId}::uuid, ${phone}) AS r`)).rows[0].r;
  return r === "ok" || r === "in_use" ? r : "own";
}

const warned = new Set<string>();
type Linked = { id: string; deviceId: string | null; status: string; phone: string | null; historySyncedAt: Date | null };
/**
 * Called each time WhatsApp says a number is signed in, before we call it connected. A link that has only just been made with a
 * phone in use elsewhere is cut at once, before any chat comes in. One that was already working is left alone and only logged.
 * True = the number may be used.
 */
export async function settleLink(actor: Actor, n: Linked, phone: string | undefined, provider: Pick<MessagingProvider, "deleteDevice">, db?: Db): Promise<boolean> {
  const fresh = n.status !== "connected" || (!n.phone && !n.historySyncedAt);
  if (!phone || (!fresh && phone === n.phone)) return true;
  const got = await withActor(actor, (tx) => claimPhone(tx, n.id, phone), db);
  if (got === "ok") return true;
  if (!fresh) {
    if (!warned.has(n.id)) console.warn("linked phone already used by another number", n.id); // once per run: asked every half minute
    warned.add(n.id);
    return true;
  }
  // Ours first: from here on its events belong to nobody, whatever the provider answers.
  await withActor(actor, async (tx) => {
    await tx.update(s.whatsappNumber).set({ deviceId: null, status: "disconnected", lastStatusAt: new Date(), linkRefused: got }).where(eq(s.whatsappNumber.id, n.id));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "whatsapp_number", entityId: n.id, action: "link_refused", data: { reason: got } });
  }, db);
  if (n.deviceId) await provider.deleteDevice(n.deviceId).catch((e) => console.error("refused device not removed", n.id, e instanceof Error ? e.name : "error"));
  return false;
}

/** Reads the provider status and records it. */
export async function refreshStatus(actor: Actor, id: string): Promise<string> {
  const n = await withActor(actor, async (tx) => (await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, id)))[0]);
  if (!n?.deviceId) return n?.linkRefused ?? "disconnected";
  const st = await messaging().getStatus(n.deviceId);
  const status = st.loggedIn ? "connected" : st.connected ? "connecting" : "disconnected";
  if (st.loggedIn && !(await settleLink(actor, n, st.phone, messaging()))) return (await withActor(actor, async (tx) => (await tx.select({ r: s.whatsappNumber.linkRefused }).from(s.whatsappNumber).where(eq(s.whatsappNumber.id, id)))[0]))?.r ?? "in_use";
  await withActor(actor, (tx) => tx.update(s.whatsappNumber).set({ status, lastStatusAt: new Date() }).where(eq(s.whatsappNumber.id, id)));
  return status;
}

export async function unlinkNumber(actor: Actor, id: string) {
  const n = await withActor(actor, async (tx) => (await tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.id, id)))[0]);
  if (n?.deviceId) await messaging().deleteDevice(n.deviceId).catch(() => {});
  await withActor(actor, (tx) => tx.update(s.whatsappNumber).set({ deviceId: null, status: "disconnected" }).where(eq(s.whatsappNumber.id, id)));
}

/**
 * Which numbers an employee works on (their chats are visible to them) and which one they
 * send from by default. The default must be one of their numbers (or one they own).
 */
export async function setUserNumbers(actor: Actor, userId: string, numberIds: string[], defaultId: string | null) {
  return withActor(actor, async (tx) => {
    const live = await tx.select({ id: s.whatsappNumber.id, ownerUserId: s.whatsappNumber.ownerUserId }).from(s.whatsappNumber).where(ne(s.whatsappNumber.status, "archive"));
    const ids = numberIds.filter((id) => live.some((n) => n.id === id));
    await tx.delete(s.numberHandler).where(and(eq(s.numberHandler.userId, userId), inArray(s.numberHandler.numberId, live.map((n) => n.id).length ? live.map((n) => n.id) : ["00000000-0000-0000-0000-000000000000"])));
    if (ids.length) await tx.insert(s.numberHandler).values(ids.map((numberId) => ({ numberId, userId }))).onConflictDoNothing();
    const usable = new Set([...ids, ...live.filter((n) => n.ownerUserId === userId).map((n) => n.id)]);
    const def = defaultId && usable.has(defaultId) ? defaultId : null;
    await tx.update(s.user).set({ defaultNumberId: def }).where(eq(s.user.id, userId));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "user", entityId: userId, action: "numbers", data: { numbers: ids, default: def } });
  });
}
