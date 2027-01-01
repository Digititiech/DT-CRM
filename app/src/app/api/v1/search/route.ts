import { api } from "@/lib/integrations/api";
import { searchApi } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api(null, ({ companyId, scopes, tx }, req) => searchApi(tx, companyId, scopes, new URL(req.url)));
