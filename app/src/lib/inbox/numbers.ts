import { and, asc, eq, ne, or, inArray } from "drizzle-orm";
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

/** The chat with this customer on that number (made when missing). Null when the user may not use the number. */
export async function conversationOn(actor: Actor, contactId: string, numberId: string) {
  return withActor(actor, async (tx) => {
    const { numbers } = await sendableNumbers(tx, actor);
    if (!numbers.some((n) => n.id === numberId)) return null;
    const [have] = await tx.select({ id: s.conversation.id }).from(s.conversation).where(and(eq(s.conversation.contactId, contactId), eq(s.conversation.numberId, numberId)));
    if (have) return have.id;
    const [made] = await tx.insert(s.conversation).values({ contactId, numberId }).onConflictDoNothing().returning({ id: s.conversation.id });
    return made?.id ?? null;
  });
}
