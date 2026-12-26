import { api, body } from "@/lib/integrations/api";
import { createFinanceDoc, financeDocs } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("finance:read", ({ companyId }, req) => financeDocs(companyId, new URL(req.url)));
export const POST = api("finance:write", async ({ tx, companyId }, req) => createFinanceDoc(tx, companyId, await body(req)));
