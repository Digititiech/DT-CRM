import { api } from "@/lib/integrations/api";
import { listNumbersApi } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("numbers:read", ({ tx }) => listNumbersApi(tx));
