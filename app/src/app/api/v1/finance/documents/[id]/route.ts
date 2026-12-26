import { api } from "@/lib/integrations/api";
import { financeDoc } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("finance:read", ({ companyId }, _req, p) => financeDoc(companyId, p.id));
