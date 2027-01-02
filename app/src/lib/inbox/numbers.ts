import { channelOf } from "@/lib/channels";
import { and, asc, desc, eq, ne, or, inArray, sql } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";

/**
 * The WhatsApp numbers a user may send from: every live number for admins, the numbers
 * they own or are assigned to for employees. Their default comes first.
 */
export async function sendableNumbers(tx: Tx, actor: Actor) {
  const live = and(ne(s.whatsappNumber.status, "archive"), ne(s.whatsappNumber.type, "promotion"));
  const cols = { id: s.whatsappNumber.id, label: s.whatsappNumber.label, phone: s.whatsappNumber.phone, status: s.whatsappNumber.status, type: s.whatsappNumber.type, ownerUserId: s.whatsappNumber.ownerUserId };
  let rows;
  if (actor.kind === "user" && actor.role === "agent") {
    const handled = (await tx.select({ id: s.numberHandler.numberId }).from(s.numberHandler).where(eq(s.numberHandler.userId, actor.userId))).map((r) => r.id);
    rows = await tx
      .select(cols)
      .from(s.whatsappNumber)
      .where(and(live, or(eq(s.whatsappNumber.ownerUserId, actor.userId), handled.length ? inArray(s.whatsappNumber.id, handled) : undefined)))
      .orderBy(asc(s.whatsappNumber.label));
  } else rows = await tx.select(cols).from(s.whatsappNumber).where(live).orderBy(asc(s.whatsappNumber.label));
  let def: string | null = null;
  if (actor.kind === "user") {
    const [u] = await tx.select({ d: s.user.defaultNumberId }).from(s.user).where(eq(s.user.id, actor.userId));
    def = u?.d && rows.some((r) => r.id === u.d) ? u.d : null;
  }
  def ??= rows.find((r) => actor.kind === "user" && r.ownerUserId === actor.userId)?.id ?? rows[0]?.id ?? null;
  return { numbers: [...rows].sort((a, b) => (a.id === def ? -1 : b.id === def ? 1 : 0)), defaultId: def };
}

export async function myNumbers(actor: Actor) {
  return withActor(actor, (tx) => sendableNumbers(tx, actor));
}

/**
 * Where this person's message to the customer goes out: the channel (customer × number), made when missing.
 * `wanted` first; unless it was picked on purpose (`strict`), the number the customer last wrote to, then the
 * sender's default. `make` false only says which number it would be. Only numbers the sender may use, and only channels that can reach this customer.
 */
export async function sendLeg(tx: Tx, actor: Actor, contactId: string, wanted?: string | null, strict = false, preferLeg?: string, make = true): Promise<{ conversationId: string; numberId: string } | null> {
  const [c] = await tx.select({ phone: s.contact.phone, email: s.contact.email, isGroup: s.contact.isGroup }).from(s.contact).where(eq(s.contact.id, contactId));
  if (!c) return null;
  const { numbers, defaultId } = await sendableNumbers(tx, actor);
  const legs = await tx.select().from(s.conversation).where(eq(s.conversation.contactId, contactId)).orderBy(sql`${s.conversation.lastMessageAt} DESC NULLS LAST`);
  const dialable = !c.phone.startsWith("email:") && !c.phone.startsWith("tenant-");
  const reach = numbers.filter((n) => (n.type === "email" ? !!c.email : (dialable && ["whatsapp_qr", "whatsapp_meta"].includes(channelOf(n.type))) || legs.some((l) => l.numberId === n.id && l.peerPhone)));
  // A group exists only on the numbers that are in it.
  const usable = c.isGroup ? reach.filter((n) => legs.some((l) => l.numberId === n.id)) : reach;
  const ok = (id: string | null | undefined) => (id ? usable.find((n) => n.id === id) : undefined);
  let pick = ok(wanted);
  if (!pick && strict) return null;
  if (!pick) {
    const wrote = legs.length
      ? await tx.select({ n: s.conversation.numberId }).from(s.message).innerJoin(s.conversation, eq(s.conversation.id, s.message.conversationId)).where(and(inArray(s.message.conversationId, legs.map((l) => l.id)), eq(s.message.direction, "in"))).orderBy(desc(s.message.createdAt)).limit(1)
      : [];
    const order = [ok(wrote[0]?.n), ...legs.map((l) => ok(l.numberId)), ok(defaultId), ...usable].filter((n) => !!n);
    pick = order.find((n) => n.status === "connected") ?? order[0];
  }
  if (!pick) return null;
  const mine = legs.filter((l) => l.numberId === pick.id);
  const have = mine.find((l) => l.id === preferLeg) ?? mine[0];
  if (have) return { conversationId: have.id, numberId: pick.id };
  if (!make) return { conversationId: "", numberId: pick.id };
  const [made] = await tx.insert(s.conversation).values({ contactId, numberId: pick.id }).onConflictDoNothing().returning({ id: s.conversation.id });
  if (made) return { conversationId: made.id, numberId: pick.id };
  // Another message to this customer, sent at the same moment, has just made it.
  const [theirs] = await tx.select({ id: s.conversation.id }).from(s.conversation).where(and(eq(s.conversation.contactId, contactId), eq(s.conversation.numberId, pick.id))).limit(1);
  return theirs ? { conversationId: theirs.id, numberId: pick.id } : null;
}
