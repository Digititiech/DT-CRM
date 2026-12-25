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
