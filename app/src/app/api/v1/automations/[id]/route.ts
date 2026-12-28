import { api, body } from "@/lib/integrations/api";
import { getAutomation, patchAutomation } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const GET = api("automations:read", ({ companyId }, _req, p) => getAutomation(companyId, p.id));
export const PATCH = api("automations:write", async ({ companyId }, req, p) => patchAutomation(companyId, p.id, await body(req)));
