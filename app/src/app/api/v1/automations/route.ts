import { api, body } from "@/lib/integrations/api";
import { createAutomation, listAutomations } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const GET = api("automations:read", ({ companyId }) => listAutomations(companyId));
export const POST = api("automations:write", async ({ companyId }, req) => createAutomation(companyId, await body(req)));
