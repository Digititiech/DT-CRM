import { api } from "@/lib/integrations/api";
import { reportOverview } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("reports:read", ({ companyId }, req) => reportOverview(companyId, new URL(req.url)));
