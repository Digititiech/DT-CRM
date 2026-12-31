import { and, eq, isNotNull } from "drizzle-orm";
import type { Actor, Tx } from "@/db/client";
import * as s from "@/db/schema";
import { can, hasExtra, type CompanyFeatures, type Permissions } from "@/lib/permissions/features";

/** Whose chats someone reads: the whole company's, every chat on their numbers, their own customers', or none. */
export type ChatAccess = "all" | "numbers" | "own" | "none";
type Person = { role: string; permissions: unknown };
const subject = (p: Person) => ({ role: p.role as "admin" | "manager" | "agent", platformRole: null, permissions: (p.permissions ?? {}) as Permissions });

export function chatAccess(p: Person, features: CompanyFeatures): ChatAccess {
  const who = subject(p);
  if (!can(who, features, "inbox")) return "none";
  if (p.role !== "agent") return "all";
  return hasExtra(who, features, "inbox", "all_chats") ? "numbers" : "own";
}
export const seesAllCustomers = (p: Person, features: CompanyFeatures) => p.role !== "agent" || hasExtra(subject(p), features, "contacts", "see_all");

/** The identity an employee works with, as the program builds it when they sign in (session.ts actorOf). */
export function actorFor(p: Person & { id: string }, companyId: string, features: CompanyFeatures): Actor {
  const x = (f: string, e: string) => hasExtra(subject(p), features, f, e);
  return {
    kind: "user", userId: p.id, role: subject(p).role, companyId, seeAll: x("contacts", "see_all"), teamTasks: x("tasks", "team"), allChats: x("inbox", "all_chats"),
    fin: x("finance", "reports") ? "all" : x("finance", "expenses") ? "expenses" : undefined,
  };
}

export type AccessRow = { id: string; name: string; email: string; role: string; chats: ChatAccess; allCustomers: boolean };

/** Everyone active in the company and what they read, the widest access first. */
export async function accessList(tx: Tx, companyId: string, features: CompanyFeatures): Promise<AccessRow[]> {
  const rows = await tx.select({ id: s.user.id, name: s.user.name, email: s.user.email, role: s.user.role, permissions: s.user.permissions }).from(s.user)
    .where(and(eq(s.user.companyId, companyId), eq(s.user.active, true), isNotNull(s.user.role)));
  const order: ChatAccess[] = ["all", "numbers", "own", "none"];
  return rows
    .map((r) => ({ id: r.id, name: r.name, email: r.email, role: r.role as string, chats: chatAccess(r, features), allCustomers: seesAllCustomers(r, features) }))
    .sort((a, b) => order.indexOf(a.chats) - order.indexOf(b.chats) || a.name.localeCompare(b.name));
}
