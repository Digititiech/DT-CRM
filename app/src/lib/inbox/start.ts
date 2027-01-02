import { and, eq, sql } from "drizzle-orm";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { emit } from "@/lib/automation/emit";
import { channelOf } from "@/lib/channels";
import { describeNumbers, mayStart } from "./first-contact";
import { sendableNumbers } from "./numbers";

const WHATSAPP = ["whatsapp_qr", "whatsapp_meta"];
type Contact = { id: string; ownerUserId: string | null; phone: string; name: string | null; isGroup: boolean; dnd: boolean };

const contactOf = async (tx: Tx, id: string): Promise<Contact | undefined> =>
  (await tx.select({ id: s.contact.id, ownerUserId: s.contact.ownerUserId, phone: s.contact.phone, name: s.contact.name, isGroup: s.contact.isGroup, dnd: s.contact.dnd }).from(s.contact).where(eq(s.contact.id, id)))[0];
/** A record with no phone to write to: a mailbox sender, a platform-CRM company without a number. */
const dialable = (c: Contact) => !c.isGroup && /^\d+$/.test(c.phone);
/** An employee starts chats only with customers they are responsible for (owner, 2026-12-26). */
const responsible = (actor: Actor, c: Contact) => actor.kind !== "user" || actor.role !== "agent" || c.ownerUserId === actor.userId;

/** The customer's channel on one number, made once however many people press at the same moment; a new one is logged. */
async function channelOn(tx: Tx, actor: Actor, c: Contact, numberId: string) {
  const have = () => tx.select({ id: s.conversation.id }).from(s.conversation).where(and(eq(s.conversation.contactId, c.id), eq(s.conversation.numberId, numberId))).orderBy(sql`${s.conversation.lastMessageAt} DESC NULLS LAST`).limit(1).then((r) => r[0]);
  const was = await have();
  if (was) return { id: was.id, created: false };
  const [made] = await tx.insert(s.conversation).values({ contactId: c.id, numberId }).onConflictDoNothing().returning({ id: s.conversation.id });
  if (!made) return { id: (await have()).id, created: false };
  const [n] = await tx.select({ label: s.whatsappNumber.label }).from(s.whatsappNumber).where(eq(s.whatsappNumber.id, numberId));
  await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "conversation", entityId: made.id, action: "conversation.started", data: { customer: c.name ?? c.phone, number: n?.label, contactId: c.id, numberId } });
  await emit(tx, "conversation.started", { contactId: c.id, conversationId: made.id, numberId });
  return { id: made.id, created: true };
}

/**
 * «محادثة جديدة» (owner, 2027-01-02): the customer's chat on the number the person chose. A customer has one thread, so
 * nothing is ever duplicated: a number they already have opens as it is, another one joins the same thread. No message is sent.
 */
export async function startChatTx(tx: Tx, actor: Actor, contactId: string, numberId: string) {
  const c = await contactOf(tx, contactId);
  if (!c) throw new Error("customer not found");
  if (!responsible(actor, c)) throw new Error("not_responsible");
  const n = (await sendableNumbers(tx, actor)).numbers.find((x) => x.id === numberId);
  if (!n) throw new Error("you are not assigned to this number");
  const [leg] = await tx.select({ id: s.conversation.id }).from(s.conversation).where(and(eq(s.conversation.contactId, contactId), eq(s.conversation.numberId, numberId))).limit(1);
  if (!leg) {
    if (!dialable(c) || !WHATSAPP.includes(channelOf(n.type))) throw new Error("no_phone");
    if (!(await mayStart(tx, actor))) throw new Error("new_chat_permission");
    if (c.dnd) throw new Error("customer_dnd");
    if (n.status !== "connected") throw new Error("number_down");
  }
  return channelOn(tx, actor, c, numberId);
}
export const startChat = (actor: Actor, contactId: string, numberId: string) => withActor(actor, (tx) => startChatTx(tx, actor, contactId, numberId));

/** What the «محادثة جديدة» box shows: the numbers this person may use, and why not when there is nothing to choose. */
export async function newChatOptions(actor: Actor, contactId: string) {
  return withActor(actor, async (tx) => {
    const c = await contactOf(tx, contactId);
    if (!c) return { why: "customer not found", numbers: [], chats: 0 };
    const { numbers, defaultId } = await sendableNumbers(tx, actor);
    const list = await describeNumbers(tx, c.id, numbers.filter((n) => WHATSAPP.includes(channelOf(n.type))), defaultId);
    const [{ chats }] = await tx.select({ chats: sql<number>`count(*)::int` }).from(s.conversation).where(eq(s.conversation.contactId, c.id));
    const why = !responsible(actor, c) ? "not_responsible" : !dialable(c) ? "no_phone" : !list.length ? "no number to send from"
      : list.some((n) => n.current) ? null : !(await mayStart(tx, actor)) ? "new_chat_permission" : c.dnd ? "customer_dnd" : null;
    return { why, numbers: list, chats };
  });
}

/**
 * The customer's one thread, opened by any of its channels. A customer with none gets an empty channel on the
 * owner's number (or the shared one, or any linked number). Null when no number is linked, or the person may not begin one.
 */
export async function chatForContact(actor: Actor, contactId: string): Promise<string | null> {
  return withActor(actor, async (tx) => {
    const c = await contactOf(tx, contactId);
    if (!c || c.phone.startsWith("tenant-")) return null; // a platform-CRM record with no phone yet: nothing to message
    // One thread per customer: any channel they have opens it, and a reply picks its own number (sendLeg).
    const [have] = await tx.select({ id: s.conversation.id }).from(s.conversation).where(eq(s.conversation.contactId, c.id)).orderBy(sql`${s.conversation.lastMessageAt} DESC NULLS LAST`).limit(1);
    if (have) return have.id;
    if (!responsible(actor, c) || !(await mayStart(tx, actor))) return null;
    // The user's own numbers only (an employee never starts a chat on someone else's number); their default first.
    const { numbers, defaultId } = await sendableNumbers(tx, actor);
    const pick =
      numbers.find((n) => n.id === defaultId && (actor.kind !== "user" || actor.role === "agent")) ??
      numbers.find((n) => n.ownerUserId && n.ownerUserId === c.ownerUserId) ??
      numbers.find((n) => n.id === defaultId) ??
      numbers.find((n) => n.type === "customer_service") ??
      numbers[0];
    return pick ? (await channelOn(tx, actor, c, pick.id)).id : null;
  });
}
