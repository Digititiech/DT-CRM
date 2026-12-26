import { api } from "@/lib/integrations/api";
import { listFormsApi } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("forms:read", ({ tx }) => listFormsApi(tx));
