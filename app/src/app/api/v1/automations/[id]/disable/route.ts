import { api } from "@/lib/integrations/api";
import { switchAutomation } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const POST = api("automations:publish", ({ companyId }, _req, p) => switchAutomation(companyId, p.id, false));
