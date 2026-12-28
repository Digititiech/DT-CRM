import { api, optionalBody } from "@/lib/integrations/api";
import { validateAutomation } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const POST = api("automations:write", async ({ companyId }, req, p) => validateAutomation(companyId, p.id, await optionalBody(req)));
