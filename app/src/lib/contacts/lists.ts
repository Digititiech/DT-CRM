import { and, asc, eq, isNull, or } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";

/** Saved customer filters: the employee's own, plus shared ones a manager made. */
export async function listSavedLists(actor: Actor) {
  return withActor(actor, (tx) => tx.select().from(s.contactList).orderBy(asc(s.contactList.position), asc(s.contactList.name)));
}

const ALLOWED = new Set(["view", "q", "tag", "owner", "number", "days", "sort", "rules"]);

/** Saves the current filter under a name; only known filter keys are kept. */
export async function saveList(actor: Actor, name: string, query: string, shared: boolean) {
  if (actor.kind !== "user") throw new Error("not allowed");
  const n = name.trim().slice(0, 60);
  if (!n) throw new Error("name required");
  const clean = new URLSearchParams([...new URLSearchParams(query)].filter(([k, v]) => ALLOWED.has(k) && v)).toString();
  if (!clean) throw new Error("choose a filter first");
  const isManager = actor.role === "admin" || actor.role === "manager";
  return withActor(actor, async (tx) => {
    const [r] = await tx.insert(s.contactList).values({ name: n, query: clean, userId: shared && isManager ? null : actor.userId }).returning({ id: s.contactList.id });
    return r.id;
  });
}

export async function deleteList(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const r = await tx.delete(s.contactList).where(eq(s.contactList.id, id)).returning({ id: s.contactList.id });
    if (!r.length) throw new Error("not allowed");
  });
}

/** Lists the user may change: their own, and shared ones for a company admin. */
function mine(actor: Actor) {
  if (actor.kind !== "user") throw new Error("not allowed");
  const admin = actor.role === "admin" || actor.role === "manager";
  return admin ? or(eq(s.contactList.userId, actor.userId), isNull(s.contactList.userId)) : eq(s.contactList.userId, actor.userId);
}

/** Rename, share, show as a tab, or change the filter of a smart list. */
export async function updateList(actor: Actor, id: string, v: { name?: string; shared?: boolean; pinned?: boolean; query?: string }) {
  if (actor.kind !== "user") throw new Error("not allowed");
  const admin = actor.role === "admin" || actor.role === "manager";
  const patch: Partial<typeof s.contactList.$inferInsert> = {};
  if (v.name !== undefined) {
    const n = v.name.trim().slice(0, 60);
    if (!n) throw new Error("name required");
    patch.name = n;
  }
  if (v.pinned !== undefined) patch.pinned = v.pinned;
  if (v.shared !== undefined) {
    if (!admin) throw new Error("only a company admin shares lists");
    patch.userId = v.shared ? null : actor.userId;
  }
  if (v.query !== undefined) {
    const clean = new URLSearchParams([...new URLSearchParams(v.query)].filter(([k, x]) => ALLOWED.has(k) && x)).toString();
    if (!clean) throw new Error("choose a filter first");
    patch.query = clean;
  }
  return withActor(actor, async (tx) => {
    const r = await tx.update(s.contactList).set(patch).where(and(eq(s.contactList.id, id), mine(actor))).returning({ id: s.contactList.id });
    if (!r.length) throw new Error("not allowed");
  });
}

/** Saves the new order of the tabs (ids in order). */
export async function reorderLists(actor: Actor, ids: string[]) {
  return withActor(actor, async (tx) => {
    for (const [i, id] of ids.slice(0, 100).entries()) await tx.update(s.contactList).set({ position: i }).where(and(eq(s.contactList.id, id), mine(actor)));
  });
}

/** A personal copy of a list, to change without touching the original. */
export async function duplicateList(actor: Actor, id: string, copyLabel: string) {
  if (actor.kind !== "user") throw new Error("not allowed");
  return withActor(actor, async (tx) => {
    const [l] = await tx.select().from(s.contactList).where(eq(s.contactList.id, id));
    if (!l) throw new Error("not found");
    const [r] = await tx.insert(s.contactList).values({ name: `${l.name} (${copyLabel})`.slice(0, 60), query: l.query, userId: actor.userId, position: l.position + 1 }).returning({ id: s.contactList.id });
    return r.id;
  });
}
