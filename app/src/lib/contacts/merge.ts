import { and, eq, sql } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";

/**
 * Merges a duplicate customer into another (spec: "contacts … merge").
 * Everything moves to `keepId`: every channel of the duplicate's thread
 * (its phone is kept as another phone of the customer, so new messages from it land here), requests, tasks, tags, followers, form submissions. The kept
 * customer's own values win; its empty ones are filled from the duplicate.
 * The duplicate is then deleted. Company managers only.
 */
export async function mergeContacts(actor: Actor, keepId: string, dupId: string) {
  if (actor.kind !== "system" && actor.role !== "admin" && actor.role !== "manager") throw new Error("not allowed");
  if (keepId === dupId) throw new Error("choose another customer");
  return withActor(actor, async (tx) => {
    const [keep] = await tx.select().from(s.contact).where(eq(s.contact.id, keepId));
    const [dup] = await tx.select().from(s.contact).where(eq(s.contact.id, dupId));
    if (!keep || !dup) throw new Error("customer not found");

    // The duplicate's channels join the kept thread, each remembering which phone (or email) it talks to.
    const convs = await tx.select().from(s.conversation).where(eq(s.conversation.contactId, dupId));
    for (const cv of convs) {
      const peer = cv.peerPhone || dup.phone;
      const [mine] = await tx.select().from(s.conversation).where(and(eq(s.conversation.contactId, keepId), eq(s.conversation.numberId, cv.numberId), eq(s.conversation.peerPhone, peer)));
      if (mine) {
        await tx.update(s.message).set({ conversationId: mine.id }).where(eq(s.message.conversationId, cv.id));
        await tx.execute(sql`UPDATE conversation SET last_message_at = greatest(last_message_at, ${cv.lastMessageAt}), unread_count = unread_count + ${cv.unreadCount} WHERE id = ${mine.id}`);
        await tx.delete(s.conversation).where(eq(s.conversation.id, cv.id));
      } else {
        await tx.update(s.conversation).set({ contactId: keepId, peerPhone: peer }).where(eq(s.conversation.id, cv.id));
      }
    }
    await tx.update(s.workItem).set({ contactId: keepId }).where(eq(s.workItem.contactId, dupId));
    await tx.update(s.task).set({ contactId: keepId }).where(eq(s.task.contactId, dupId));
    await tx.update(s.formSubmission).set({ contactId: keepId }).where(eq(s.formSubmission.contactId, dupId));
    await tx.execute(sql`UPDATE flow_run SET contact_id = ${keepId}, refs = jsonb_set(refs, '{contactId}', to_jsonb(${keepId}::text)) WHERE contact_id = ${dupId}`);
    await tx.execute(sql`INSERT INTO contact_tag (company_id, contact_id, tag_id) SELECT company_id, ${keepId}, tag_id FROM contact_tag WHERE contact_id = ${dupId} ON CONFLICT DO NOTHING`);
    await tx.execute(sql`INSERT INTO contact_follower (company_id, contact_id, user_id) SELECT company_id, ${keepId}, user_id FROM contact_follower WHERE contact_id = ${dupId} AND user_id IS DISTINCT FROM ${keep.ownerUserId} ON CONFLICT DO NOTHING`);
    await tx.execute(sql`DELETE FROM campaign_recipient WHERE contact_id = ${dupId}`);

    const custom = { ...((dup.custom as Record<string, unknown>) ?? {}), ...Object.fromEntries(Object.entries((keep.custom as Record<string, unknown>) ?? {}).filter(([, v]) => v !== null && v !== "" && !(Array.isArray(v) && !v.length))) };
    await tx.update(s.contactPhone).set({ contactId: keepId }).where(eq(s.contactPhone.contactId, dupId));
    await tx.delete(s.contact).where(eq(s.contact.id, dupId));
    if (!dup.isGroup && !dup.phone.startsWith("tenant-")) await tx.insert(s.contactPhone).values({ phone: dup.phone, contactId: keepId }).onConflictDoNothing();
    if (dup.email && keep.email && dup.email.toLowerCase() !== keep.email.toLowerCase()) await tx.insert(s.contactPhone).values({ phone: `email:${dup.email.toLowerCase()}`, contactId: keepId }).onConflictDoNothing();
    await tx
      .update(s.contact)
      .set({
        name: keep.name || dup.name,
        email: keep.email || dup.email,
        ownerUserId: keep.ownerUserId ?? dup.ownerUserId,
        dnd: keep.dnd || dup.dnd,
        custom,
        lastActivityAt: keep.lastActivityAt && dup.lastActivityAt ? (keep.lastActivityAt > dup.lastActivityAt ? keep.lastActivityAt : dup.lastActivityAt) : (keep.lastActivityAt ?? dup.lastActivityAt),
        updatedAt: new Date(),
      })
      .where(eq(s.contact.id, keepId));
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "contact", entityId: keepId, action: "contact.merged", data: { merged: dupId, phone: dup.phone, name: dup.name } });
    return { keepId, conversations: convs.length };
  });
}
