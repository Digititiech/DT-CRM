import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import * as s from "@/db/schema";

/**
 * The customer behind a phone (or "email:…"): their main one, or another one kept when two records were
 * merged. `peer` is set only for the latter: the address their messages on it must go back to.
 */
export async function contactByPhone(tx: Tx, phone: string): Promise<{ contact: typeof s.contact.$inferSelect; peer: string } | null> {
  const [c] = await tx.select().from(s.contact).where(eq(s.contact.phone, phone));
  if (c) return { contact: c, peer: "" };
  const [o] = await tx.select({ c: s.contact }).from(s.contactPhone).innerJoin(s.contact, eq(s.contact.id, s.contactPhone.contactId)).where(eq(s.contactPhone.phone, phone));
  return o ? { contact: o.c, peer: phone } : null;
}
