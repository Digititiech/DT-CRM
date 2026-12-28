import { getSessionUser } from "@/lib/auth";

/** Added to a form's address by the "open" buttons inside the program. */
export const INSIDE = "in=1";

/**
 * The employee filling a form in, or null. The mark in the address is not enough (anyone can copy it to a
 * customer): there must also be a signed-in user working in the form's own company.
 */
export async function staffFiller(companyId: string, marked: boolean) {
  if (!marked) return null;
  const u = await getSessionUser().catch(() => null);
  return u && u.companyId === companyId ? { userId: u.id, name: u.name } : null;
}
