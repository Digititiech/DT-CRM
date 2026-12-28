import { api } from "@/lib/integrations/api";
import { quoteToInvoiceApi } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const POST = api("finance:write", ({ companyId }, _req, p) => quoteToInvoiceApi(companyId, p.id));
