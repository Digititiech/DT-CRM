import { api } from "@/lib/integrations/api";
import { automationVersions } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const GET = api("automations:read", ({ companyId }, _req, p) => automationVersions(companyId, p.id));
