import { api, body } from "@/lib/integrations/api";
import { listConversationsApi, startConversationApi } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("conversations:read", ({ tx }, req) => listConversationsApi(tx, new URL(req.url)));
/** The customer's chat on one number: made empty when missing, returned as it is when there. Sends nothing. */
export const POST = api("conversations:write", async ({ tx }, req) => startConversationApi(tx, await body(req)));
