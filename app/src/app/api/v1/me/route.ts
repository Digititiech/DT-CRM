import { eq } from "drizzle-orm";
import * as s from "@/db/schema";
import { api } from "@/lib/integrations/api";

export const dynamic = "force-dynamic";

/** Which company this key belongs to, its permissions and its workflows. */
export const GET = api(null, async ({ tx, companyId, scopes }) => {
  const [c] = await tx.select({ name: s.company.name, slug: s.company.slug }).from(s.company).where(eq(s.company.id, companyId));
  const types = await tx.select({ key: s.workItemType.key, name: s.workItemType.nameAr, stages: s.workItemType.stages }).from(s.workItemType);
  return { company: c, scopes, workflows: types };
});
