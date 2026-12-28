import { api, optionalBody } from "@/lib/integrations/api";
import { deliveryApi } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const POST = api("finance:write", async ({ companyId }, req, p) => deliveryApi(companyId, p.id, await optionalBody(req)));
