import { agentContactScope } from "@/lib/visibility";
import { and, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";

const uid = (a: Actor) => (a.kind === "user" ? a.userId : "");

/** Everything the home page shows, in one transaction, scoped by RLS like every other page. */
export async function homeData(actor: Actor, now = new Date(), waitingMax = 6) {
  return withActor(actor, async (tx) => {
    const me = uid(actor);
    const hourAgo = new Date(now.getTime() - 3600e3);
    const threeDays = new Date(now.getTime() - 3 * 864e5);
    const dayStart = new Date(now.getTime() - (((now.getUTCHours() + 4) % 24) * 3600e3 + now.getUTCMinutes() * 60e3 + now.getUTCSeconds() * 1e3)); // Dubai midnight
    const yesterday = new Date(dayStart.getTime() - 864e5);

    const [unread] = await tx
      .select({ n: sql<number>`count(distinct ${s.conversation.contactId})::int`, old: sql<number>`count(distinct ${s.conversation.contactId}) filter (where ${s.conversation.lastMessageAt} < ${hourAgo})::int` })
      .from(s.conversation)
      .where(and(gt(s.conversation.unreadCount, 0), agentContactScope(actor, s.conversation.contactId)));
    const [mine] = await tx
      .select({ n: sql<number>`count(*)::int`, late: sql<number>`count(*) filter (where ${s.workItem.lastActivityAt} < ${threeDays})::int` })
      .from(s.workItem)
      .where(and(eq(s.workItem.assigneeUserId, me), eq(s.workItem.status, "open"), isNull(s.workItem.archivedAt)));
    const [fresh] = await tx
      .select({
        today: sql<number>`count(*) filter (where ${s.workItem.createdAt} >= ${dayStart})::int`,
        yesterday: sql<number>`count(*) filter (where ${s.workItem.createdAt} >= ${yesterday} and ${s.workItem.createdAt} < ${dayStart})::int`,
      })
      .from(s.workItem)
      .where(and(gt(s.workItem.createdAt, yesterday), agentContactScope(actor, s.workItem.contactId)));
    const [complaints] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(s.workItem)
      .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
      .where(and(eq(s.workItemType.key, "complaint"), eq(s.workItem.status, "open"), isNull(s.workItem.archivedAt), agentContactScope(actor, s.workItem.contactId)));

    // Waiting for a reply: the newest message in the customer's thread, over every number, is theirs.
    const waiting = await tx
      .select({
        id: s.conversation.id,
        contactId: s.contact.id,
        lastMessageAt: s.conversation.lastMessageAt,
        contactName: s.contact.name,
        contactPhone: s.contact.phone,
        preview: sql<string | null>`(SELECT m.body FROM message m JOIN conversation x ON x.id = m.conversation_id WHERE x.contact_id = "conversation"."contact_id" AND m.kind <> 'note' ORDER BY m.created_at DESC LIMIT 1)`,
        lastIn: sql<boolean>`(SELECT m.direction = 'in' FROM message m JOIN conversation x ON x.id = m.conversation_id WHERE x.contact_id = "conversation"."contact_id" AND m.kind <> 'note' ORDER BY m.created_at DESC LIMIT 1)`,
      })
      .from(s.conversation)
      .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
      .where(and(gt(s.conversation.unreadCount, 0), ne(s.whatsappNumber.status, "archive"), agentContactScope(actor, s.conversation.contactId)))
      .orderBy(s.conversation.lastMessageAt)
      .limit(Math.max(30, waitingMax * 3));
    const numbers = await tx
      .select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label, status: s.whatsappNumber.status, lastStatusAt: s.whatsappNumber.lastStatusAt, lastSyncAt: s.whatsappNumber.lastSyncAt, ownerUserId: s.whatsappNumber.ownerUserId, type: s.whatsappNumber.type })
      .from(s.whatsappNumber)
      .where(ne(s.whatsappNumber.status, "archive"))
      .orderBy(s.whatsappNumber.label);
    const [unowned] = await tx.select({ n: sql<number>`count(*)::int` }).from(s.contact).where(and(isNull(s.contact.ownerUserId), isNull(s.contact.archivedAt), eq(s.contact.isGroup, false), agentContactScope(actor, s.contact.id)));
    return {
      stats: { unread: unread.n, unreadOld: unread.old, mine: mine.n, mineLate: mine.late, today: fresh.today, yesterday: fresh.yesterday, complaints: complaints.n },
      waiting: waiting.filter((w, i) => w.lastIn !== false && waiting.findIndex((x) => x.contactId === w.contactId) === i).slice(0, waitingMax),
      numbers,
      unowned: unowned.n,
    };
  });
}

