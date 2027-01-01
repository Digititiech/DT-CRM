import { and, asc, eq, inArray, ne, or } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { QR_TYPES } from "@/lib/channels";
import { syncState } from "./sync";

/**
 * A company's WhatsApp numbers, counted one way on every page: live QR numbers, the ones its package counts. Mailboxes,
 * Meta channels and the record of old chats are not numbers. "Working" means read in the last minutes, not only linked.
 */
export const isNumber = and(ne(s.whatsappNumber.status, "archive"), eq(s.whatsappNumber.isHistory, false), inArray(s.whatsappNumber.type, [...QR_TYPES]));

export async function numbersSummary(tx: Tx, now = new Date()) {
  const rows = await tx
    .select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label, status: s.whatsappNumber.status, lastSyncAt: s.whatsappNumber.lastSyncAt, lastStatusAt: s.whatsappNumber.lastStatusAt, ownerUserId: s.whatsappNumber.ownerUserId })
    .from(s.whatsappNumber)
    .where(isNumber)
    .orderBy(asc(s.whatsappNumber.label));
  const list = rows.map((n) => ({ ...n, state: syncState(n, now) }));
  return { all: list.length, working: list.filter((n) => n.state === "ok").length, list };
}

/** Numbers that are not being read now and matter to this person: all of them for managers, their own for an employee. */
export async function numbersInTrouble(actor: Actor, everyNumber: boolean) {
  return withActor(actor, async (tx) => {
    const { list } = await numbersSummary(tx);
    // Never linked yet: being set up, not in trouble.
    const bad = list.filter((n) => n.state !== "ok" && (n.lastSyncAt || n.status !== "connecting"));
    if (!bad.length || everyNumber) return bad;
    const me = actor.kind === "user" ? actor.userId : "";
    const mine = new Set((await tx.select({ id: s.numberHandler.numberId }).from(s.numberHandler).where(or(eq(s.numberHandler.userId, me)))).map((r) => r.id));
    return bad.filter((n) => n.ownerUserId === me || mine.has(n.id));
  });
}
