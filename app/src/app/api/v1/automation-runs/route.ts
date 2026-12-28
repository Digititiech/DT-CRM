import { api } from "@/lib/integrations/api";
import { listAutomationRuns } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const GET = api("automations:read", ({ companyId }, req) => listAutomationRuns(companyId, new URL(req.url)));
