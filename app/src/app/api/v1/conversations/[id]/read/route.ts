import { api } from "@/lib/integrations/api";
import { markConversationRead } from "@/lib/integrations/api-more";

export const POST = api("conversations:write", ({ tx }, _req, p) => markConversationRead(tx, p.id, true));
export const DELETE = api("conversations:write", ({ tx }, _req, p) => markConversationRead(tx, p.id, false));
