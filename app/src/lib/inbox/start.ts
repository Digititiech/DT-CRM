import { and, desc, eq, ne, sql } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { sendableNumbers } from "./numbers";

/**
 * The chat to open for a customer: their newest one on a linked number, else a
 * new empty one on the owner's number (or the shared one, or any linked number),
 * else their newest past chat. Null only when they have no chat and no number is linked.
 */
export async function chatForContact(actor: Actor, contactId: string): Promise<string | null> {
  return withActor(actor, async (tx) => {
    const [c] = await tx.select({ id: s.contact.id, ownerUserId: s.contact.ownerUserId, phone: s.contact.phone }).from(s.contact).where(eq(s.contact.id, contactId));
    if (!c || c.phone.startsWith("tenant-")) return null; // a platform-CRM record with no phone yet: nothing to message
    // An employee opens chats only with customers they are responsible for (owner, 2026-12-26).
    if (actor.kind === "user" && actor.role === "agent" && c.ownerUserId !== actor.userId) return null;
    const [live] = await tx
      .select({ id: s.conversation.id })
      .from(s.conversation)
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
      .where(and(eq(s.conversation.contactId, c.id), ne(s.whatsappNumber.status, "archive")))
      .orderBy(sql`${s.conversation.lastMessageAt} DESC NULLS LAST`)
      .limit(1);
    if (live) return live.id;
    // The user's own numbers only (an employee never starts a chat on someone else's number); their default first.
    const { numbers, defaultId } = await sendableNumbers(tx, actor);
    const pick =
      numbers.find((n) => n.id === defaultId && (actor.kind !== "user" || actor.role === "agent")) ??
      numbers.find((n) => n.ownerUserId && n.ownerUserId === c.ownerUserId) ??
      numbers.find((n) => n.id === defaultId) ??
      numbers.find((n) => n.type === "customer_service") ??
      numbers[0];
    if (pick) {
      const [made] = await tx.insert(s.conversation).values({ contactId: c.id, numberId: pick.id }).onConflictDoNothing().returning({ id: s.conversation.id });
      if (made) return made.id;
      const [again] = await tx.select({ id: s.conversation.id }).from(s.conversation).where(and(eq(s.conversation.contactId, c.id), eq(s.conversation.numberId, pick.id)));
      if (again) return again.id;
    }
    const [past] = await tx.select({ id: s.conversation.id }).from(s.conversation).where(eq(s.conversation.contactId, c.id)).orderBy(sql`${s.conversation.lastMessageAt} DESC NULLS LAST`).limit(1);
    return past?.id ?? null;
  });
}
