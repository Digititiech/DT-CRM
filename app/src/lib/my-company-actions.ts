"use server";
import { redirect } from "next/navigation";
import { getSessionIds } from "@/lib/auth";
import { switchMyCompany } from "@/lib/session";

/** The switcher at the top of the page: opens another company I work in. The page then loads afresh (see CompanySwitcher). */
export async function openMyCompanyAction(companyId: string) {
  const ids = await getSessionIds();
  if (!ids) redirect("/login");
  await switchMyCompany(ids.userId, ids.sessionId, companyId);
}
