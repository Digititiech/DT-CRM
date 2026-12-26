import { and, eq } from "drizzle-orm";
import { withActor, withSystem, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { messaging } from "@/lib/messaging";
import { normalisePhone } from "@/lib/admin/numbers";
import { sendableNumbers } from "./numbers";
import { groupContact } from "./ingest";

export class GroupError extends Error {}

/** Pulls the groups of the user's linked numbers from WhatsApp and lists each in the inbox. */
export async function syncGroups(actor: Actor) {
  const p = messaging();
  if (!p.listGroups) throw new GroupError("this WhatsApp connection cannot list groups");
  const { numbers } = await withActor(actor, (tx) => sendableNumbers(tx, actor));
  const linked = await withActor(actor, (tx) => tx.select().from(s.whatsappNumber).where(eq(s.whatsappNumber.status, "connected")));
  let count = 0;
  for (const n of linked.filter((x) => numbers.some((m) => m.id === x.id) && x.deviceId)) {
    const groups = await p.listGroups(n.deviceId!);
    await withSystem(actor.companyId, async (tx) => {
      for (const g of groups) {
        const c = await groupContact(tx, n, g.jid, g.name || null);
        await tx.insert(s.conversation).values({ contactId: c.id, numberId: n.id }).onConflictDoNothing();
        count++;
      }
    });
  }
  return count;
}

/** The group behind a chat the user can open (RLS decides), with its WhatsApp number. */
async function groupOf(actor: Actor, conversationId: string) {
  const [r] = await withActor(actor, (tx) =>
    tx
      .select({ jid: s.contact.phone, isGroup: s.contact.isGroup, contactId: s.contact.id, deviceId: s.whatsappNumber.deviceId, status: s.whatsappNumber.status, numberId: s.whatsappNumber.id })
      .from(s.conversation)
      .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
      .where(eq(s.conversation.id, conversationId)),
  );
  if (!r || !r.isGroup) throw new GroupError("not a group chat");
  if (!r.deviceId || r.status !== "connected") throw new GroupError("the number of this group is not connected");
  return r as typeof r & { deviceId: string };
}

export async function groupDetails(actor: Actor, conversationId: string) {
  const g = await groupOf(actor, conversationId);
  const p = messaging();
  if (!p.groupInfo) throw new GroupError("this WhatsApp connection cannot read groups");
  const info = await p.groupInfo(g.deviceId, g.jid);
  if (!info) throw new GroupError("group not found on WhatsApp");
  const [num] = await withActor(actor, (tx) => tx.select({ phone: s.whatsappNumber.phone }).from(s.whatsappNumber).where(eq(s.whatsappNumber.id, g.numberId)));
  const me = info.members.find((m) => m.phone && m.phone === num?.phone);
  if (info.name) await withSystem(actor.companyId, (tx) => tx.update(s.contact).set({ name: info.name }).where(and(eq(s.contact.id, g.contactId), eq(s.contact.isGroup, true))));
  return { ...info, iAmAdmin: !!(me?.admin || me?.superAdmin) };
}

const audit = (actor: Actor, contactId: string, action: string, data: Record<string, unknown>) =>
  withActor(actor, (tx) => tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "group", entityId: contactId, action, data }));

export async function changeMembers(actor: Actor, conversationId: string, action: "add" | "remove" | "promote" | "demote", phones: string[]) {
  const list = phones.map((x) => normalisePhone(x)).filter((x) => x.length >= 7);
  if (!list.length) throw new GroupError("give at least one phone number");
  const g = await groupOf(actor, conversationId);
  const p = messaging();
  if (!p.groupParticipants) throw new GroupError("this WhatsApp connection cannot manage groups");
  await p.groupParticipants(g.deviceId, g.jid, action, list);
  await audit(actor, g.contactId, `members.${action}`, { phones: list });
}

export async function renameGroup(actor: Actor, conversationId: string, name: string) {
  const v = name.trim();
  if (!v || v.length > 25) throw new GroupError("a group name is 1 to 25 characters");
  const g = await groupOf(actor, conversationId);
  const p = messaging();
  if (!p.groupRename) throw new GroupError("this WhatsApp connection cannot manage groups");
  await p.groupRename(g.deviceId, g.jid, v);
  await withSystem(actor.companyId, (tx) => tx.update(s.contact).set({ name: v, updatedAt: new Date() }).where(eq(s.contact.id, g.contactId)));
  await audit(actor, g.contactId, "renamed", { name: v });
}

export async function groupInvite(actor: Actor, conversationId: string, reset = false) {
  const g = await groupOf(actor, conversationId);
  const p = messaging();
  if (!p.groupInviteLink) throw new GroupError("this WhatsApp connection cannot manage groups");
  const link = await p.groupInviteLink(g.deviceId, g.jid, reset);
  if (reset) await audit(actor, g.contactId, "invite_reset", {});
  return link;
}

export async function leaveGroup(actor: Actor, conversationId: string) {
  const g = await groupOf(actor, conversationId);
  const p = messaging();
  if (!p.groupLeave) throw new GroupError("this WhatsApp connection cannot manage groups");
  await p.groupLeave(g.deviceId, g.jid);
  await audit(actor, g.contactId, "left", {});
}
