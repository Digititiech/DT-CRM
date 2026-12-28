import { api } from "@/lib/integrations/api";
import { cancelAutomationRun } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const POST = api("automations:run", ({ companyId }, _req, p) => cancelAutomationRun(companyId, p.id));
