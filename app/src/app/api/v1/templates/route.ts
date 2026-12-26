import { api } from "@/lib/integrations/api";
import { listTemplatesApi } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("templates:read", ({ tx }) => listTemplatesApi(tx));
