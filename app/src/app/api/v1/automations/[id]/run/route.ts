import { api, optionalBody } from "@/lib/integrations/api";
import { startAutomation } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const POST = api("automations:run", async ({ tx, companyId }, req, p) => startAutomation(tx, companyId, p.id, await optionalBody(req), req.headers.get("idempotency-key")));
