import { api } from "@/lib/integrations/api";
import { listConversationsApi } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("conversations:read", ({ tx }, req) => listConversationsApi(tx, new URL(req.url)));
