import { api } from "@/lib/integrations/api";
import { publishAutomation } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const POST = api("automations:publish", ({ companyId }, _req, p) => publishAutomation(companyId, p.id));
