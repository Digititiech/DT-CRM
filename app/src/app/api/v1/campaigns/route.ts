import { api } from "@/lib/integrations/api";
import { listCampaignsApi } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("campaigns:read", ({ tx }) => listCampaignsApi(tx));
