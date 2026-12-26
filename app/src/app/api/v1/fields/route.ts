import { api } from "@/lib/integrations/api";
import { listFields } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("fields:read", ({ tx }) => listFields(tx));
