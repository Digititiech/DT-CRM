import { api, body } from "@/lib/integrations/api";
import { createExpense, financeExpenses } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("finance:read", ({ companyId }, req) => financeExpenses(companyId, new URL(req.url)));
export const POST = api("finance:write", async ({ companyId }, req) => createExpense(companyId, await body(req)));
