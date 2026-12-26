import { api } from "@/lib/integrations/api";
import { issueFinanceDoc } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const POST = api("finance:write", ({ companyId }, _req, p) => issueFinanceDoc(companyId, p.id));
