import { inArray } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { assignOwner } from "@/lib/work/service";
import { deleteContactData, setArchived, setDnd } from "./profile";

export type BulkAction =
  | { kind: "owner"; userId: string | null }
  | { kind: "tag_add"; tag: string }
  | { kind: "tag_remove"; tag: string }
  | { kind: "archive" }
  | { kind: "unarchive" }
  | { kind: "dnd_on" }
  | { kind: "dnd_off" }
  | { kind: "delete" };

/**
 * One action on many picked customers (at most a page, 100). Each customer goes
 * through the same checks as doing it one by one; the result says how many
 * changed and how many were refused (not visible, not allowed).
 */
export async function bulkContacts(actor: Actor, ids: string[], action: BulkAction) {
  const list = [...new Set(ids)].slice(0, 100);
  let done = 0, failed = 0;
  if (action.kind === "tag_add" || action.kind === "tag_remove") {
    const name = action.tag.trim().slice(0, 60);
    if (!name) throw new Error("tag required");
    return withActor(actor, async (tx) => {
      const visible = (await tx.select({ id: s.contact.id }).from(s.contact).where(inArray(s.contact.id, list))).map((r) => r.id);
      if (action.kind === "tag_add") {
        await tx.insert(s.tag).values({ name }).onConflictDoNothing();
        const [t] = await tx.select({ id: s.tag.id }).from(s.tag).where(inArray(s.tag.name, [name]));
        if (visible.length) await tx.insert(s.contactTag).values(visible.map((contactId) => ({ contactId, tagId: t.id }))).onConflictDoNothing();
      } else {
        const [t] = await tx.select({ id: s.tag.id }).from(s.tag).where(inArray(s.tag.name, [name]));
        if (t && visible.length) {
          const { and, eq } = await import("drizzle-orm");
          await tx.delete(s.contactTag).where(and(eq(s.contactTag.tagId, t.id), inArray(s.contactTag.contactId, visible)));
        }
      }
      await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "contact", entityId: "bulk", action: action.kind, data: { tag: name, n: visible.length } });
      return { done: visible.length, failed: list.length - visible.length };
    });
  }
  for (const id of list) {
    try {
      if (action.kind === "owner") await assignOwner(actor, id, action.userId);
      else if (action.kind === "archive" || action.kind === "unarchive") await setArchived(actor, id, action.kind === "archive");
      else if (action.kind === "dnd_on" || action.kind === "dnd_off") await setDnd(actor, id, action.kind === "dnd_on");
      else if (action.kind === "delete") await deleteContactData(actor, id);
      done++;
    } catch {
      failed++;
    }
  }
  return { done, failed };
}

/**
 * The same actions on every customer matching the customers page's filter
 * ("pick all N"). Done set-based (one statement each, deletes in batches of
 * 200), so tens of thousands finish in seconds; one audit entry records it.
 */
export async function bulkContactsByQuery(actor: Actor, query: string, action: BulkAction) {
  const { contactQueryFrom, contactWhere } = await import("./list");
  const { and, eq, sql } = await import("drizzle-orm");
  const where = contactWhere(actor, contactQueryFrom(query));
  const uid = actor.kind === "user" ? actor.userId : null;
  const log = (tx: Parameters<Parameters<typeof withActor>[1]>[0], n: number, data: Record<string, unknown> = {}) =>
    tx.insert(s.auditLog).values({ actorUserId: uid, entity: "contact", entityId: "bulk", action: `bulk.${action.kind}`, data: { query, n, ...data } });
  if (action.kind === "delete") {
    if (actor.kind === "user" && actor.role !== "admin") throw new Error("only a company admin can delete customer data");
    let done = 0;
    for (let round = 0; round < 500; round++) {
      const n = await withActor(actor, async (tx) => {
        const ids = (await tx.select({ id: s.contact.id }).from(s.contact).where(where).limit(200)).map((r) => r.id);
        if (!ids.length) return 0;
        await tx.delete(s.contact).where(inArray(s.contact.id, ids));
        return ids.length;
      });
      if (!n) break;
      done += n;
    }
    await withActor(actor, (tx) => log(tx, done));
    return { done, failed: 0 };
  }
  return withActor(actor, async (tx) => {
    let n = 0;
    const now = new Date();
    if (action.kind === "owner") {
      if (action.userId) {
        const [u] = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.id, action.userId), eq(s.user.active, true)));
        if (!u) throw new Error("employee not found or inactive");
      }
      n = (await tx.update(s.contact).set({ ownerUserId: action.userId, updatedAt: now }).where(where).returning({ id: s.contact.id })).length;
    } else if (action.kind === "archive" || action.kind === "unarchive") {
      n = (await tx.update(s.contact).set({ archivedAt: action.kind === "archive" ? now : null, updatedAt: now }).where(where).returning({ id: s.contact.id })).length;
    } else if (action.kind === "dnd_on" || action.kind === "dnd_off") {
      n = (await tx.update(s.contact).set({ dnd: action.kind === "dnd_on", dndAt: action.kind === "dnd_on" ? now : null, updatedAt: now }).where(where).returning({ id: s.contact.id })).length;
    } else if (action.kind === "tag_add" || action.kind === "tag_remove") {
      const name = action.tag.trim().slice(0, 60);
      if (!name) throw new Error("tag required");
      if (action.kind === "tag_add") await tx.insert(s.tag).values({ name }).onConflictDoNothing();
      const [t] = await tx.select({ id: s.tag.id }).from(s.tag).where(eq(s.tag.name, name));
      if (t) {
        const ids = tx.select({ id: s.contact.id }).from(s.contact).where(where);
        n = action.kind === "tag_add"
          ? ((await tx.execute(sql`INSERT INTO contact_tag (company_id, contact_id, tag_id) SELECT app.cid(), x.id, ${t.id} FROM (${ids}) x ON CONFLICT DO NOTHING`)) as { rowCount?: number }).rowCount ?? 0
          : (await tx.delete(s.contactTag).where(and(eq(s.contactTag.tagId, t.id), inArray(s.contactTag.contactId, ids))).returning({ id: s.contactTag.contactId })).length;
      }
    }
    await log(tx, n);
    return { done: n, failed: 0 };
  });
}
