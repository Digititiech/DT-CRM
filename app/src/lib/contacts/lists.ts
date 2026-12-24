import { asc, eq } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";

/** Saved customer filters: the employee's own, plus shared ones a manager made. */
export async function listSavedLists(actor: Actor) {
  return withActor(actor, (tx) => tx.select().from(s.contactList).orderBy(asc(s.contactList.name)));
}

const ALLOWED = new Set(["view", "q", "tag", "owner", "number", "days", "sort"]);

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
