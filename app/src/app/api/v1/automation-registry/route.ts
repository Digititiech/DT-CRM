import { api } from "@/lib/integrations/api";
import { automationRegistry } from "@/lib/integrations/api-flows";

export const dynamic = "force-dynamic";
export const GET = api("automations:read", ({ tx }) => automationRegistry(tx));
