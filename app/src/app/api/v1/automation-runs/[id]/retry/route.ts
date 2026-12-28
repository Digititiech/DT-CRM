import { api } from "@/lib/integrations/api";
import { retryAutomationRun } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const POST = api("automations:run", ({ companyId }, _req, p) => retryAutomationRun(companyId, p.id));
