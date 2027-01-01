import { api, body } from "@/lib/integrations/api";
import { financeStatement } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("finance:read", ({ companyId }, req) => financeStatement(companyId, new URL(req.url)));
