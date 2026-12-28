import { api, optionalBody } from "@/lib/integrations/api";
import { sendDocApi } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const POST = api("finance:write", async ({ companyId }, req, p) => sendDocApi(companyId, p.id, await optionalBody(req)));
