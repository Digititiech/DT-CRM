import { and, desc, eq, sql } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";

const uid = (a: Actor) => (a.kind === "user" ? a.userId : null);
const audit = (actorUserId: string | null, id: string, action: string, data: object = {}) => ({ actorUserId, entity: "contact", entityId: id, action, data });

/** Do-not-disturb on or off. Bulk sends and automations must skip contacts with dnd. */
export async function setDnd(actor: Actor, id: string, on: boolean) {
  return withActor(actor, async (tx) => {
    const r = await tx.update(s.contact).set({ dnd: on, dndAt: on ? new Date() : null, updatedAt: new Date() }).where(eq(s.contact.id, id)).returning({ id: s.contact.id });
    if (!r.length) throw new Error("not found");
    await tx.insert(s.auditLog).values(audit(uid(actor), id, on ? "dnd.on" : "dnd.off"));
  });
}

export async function setArchived(actor: Actor, id: string, archived: boolean) {
  return withActor(actor, async (tx) => {
    const r = await tx.update(s.contact).set({ archivedAt: archived ? new Date() : null, updatedAt: new Date() }).where(eq(s.contact.id, id)).returning({ id: s.contact.id });
    if (!r.length) throw new Error("not found");
    await tx.insert(s.auditLog).values(audit(uid(actor), id, archived ? "archived" : "unarchived"));
  });
}

/**
 * Data-protection deletion: removes the customer with their conversations,
 * messages and requests (cascade). Only company admins (enforced by RLS too).
 * The audit entry keeps no personal data, only that a deletion happened.
 */
/** Data-protection delete; the caller has checked the typed confirmation word. */
export async function deleteContactData(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const [c] = await tx.select({ phone: s.contact.phone }).from(s.contact).where(eq(s.contact.id, id));
    if (!c) throw new Error("not found");
    const r = await tx.delete(s.contact).where(eq(s.contact.id, id)).returning({ id: s.contact.id });
    if (!r.length) throw new Error("only a company admin can delete customer data");
    await tx.insert(s.auditLog).values(audit(uid(actor), id, "deleted", { reason: "data-protection request" }));
  });
}

export type TimelineKind = "request" | "message" | "change";
export type TimelineEntry = {
  at: Date;
  kind: TimelineKind;
  key: string;
  vars: Record<string, string>;
  href?: string;
  archived?: boolean;
};

/** One history for the profile: requests opened/closed, conversations, and record changes. */
export async function contactTimeline(actor: Actor, id: string, filter: "all" | "request" | "message" | "archived" = "all") {
  return withActor(actor, async (tx) => {
    const out: TimelineEntry[] = [];
    if (filter !== "message") {
      const items = await tx
        .select({ id: s.workItem.id, ref: s.workItem.ref, typeAr: s.workItemType.nameAr, typeEn: s.workItemType.nameEn, status: s.workItem.status, createdAt: s.workItem.createdAt, lastActivityAt: s.workItem.lastActivityAt, archivedAt: s.workItem.archivedAt })
        .from(s.workItem)
        .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
        .where(and(eq(s.workItem.contactId, id), filter === "archived" ? sql`${s.workItem.archivedAt} is not null` : undefined))
        .orderBy(desc(s.workItem.createdAt))
        .limit(200);
      for (const w of items) {
        const vars = { type: w.typeAr, typeEn: w.typeEn, ref: String(w.ref), status: w.status };
        out.push({ at: w.createdAt, kind: "request", key: "itemCreated", vars, href: `/work/item/${w.id}`, archived: !!w.archivedAt });
        if (w.status !== "open") out.push({ at: w.lastActivityAt ?? w.createdAt, kind: "request", key: "itemClosed", vars, href: `/work/item/${w.id}`, archived: !!w.archivedAt });
      }
    }
    if (filter === "all" || filter === "message") {
      // One thread per customer: its last message, and every number it runs on.
      const convs = await tx
        .select({ id: s.conversation.id, label: s.whatsappNumber.label, at: s.conversation.lastMessageAt })
        .from(s.conversation)
        .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.conversation.numberId))
        .where(and(eq(s.conversation.contactId, id), sql`${s.conversation.lastMessageAt} is not null`))
        .orderBy(desc(s.conversation.lastMessageAt));
      if (convs[0]?.at) out.push({ at: convs[0].at, kind: "message", key: "msgThread", vars: { number: [...new Set(convs.map((c) => c.label))].join("، ") }, href: `/inbox/${convs[0].id}` });
    }
    if (filter === "all") {
      const changes = await tx
        .select({ at: s.auditLog.at, action: s.auditLog.action })
        .from(s.auditLog)
        .where(and(eq(s.auditLog.entity, "contact"), eq(s.auditLog.entityId, id)))
        .orderBy(desc(s.auditLog.at))
        .limit(50);
      for (const h of changes) out.push({ at: h.at, kind: "change", key: `audit.${h.action.replace(/\./g, "_")}`, vars: {} });
    }
    return out.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 200);
  });
}
