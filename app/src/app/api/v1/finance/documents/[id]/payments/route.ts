import { api, body } from "@/lib/integrations/api";
import { payFinanceDoc } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const POST = api("finance:write", async ({ companyId }, req, p) => payFinanceDoc(companyId, p.id, await body(req)));
