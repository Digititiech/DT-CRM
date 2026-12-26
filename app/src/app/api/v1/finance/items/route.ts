import { api, body } from "@/lib/integrations/api";
import { createFinanceItem, financeItems } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("finance:read", ({ companyId }) => financeItems(companyId));
export const POST = api("finance:write", async ({ companyId }, req) => createFinanceItem(companyId, await body(req)));
