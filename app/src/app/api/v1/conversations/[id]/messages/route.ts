import { api } from "@/lib/integrations/api";
import { conversationMessages } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("conversations:read", ({ tx }, req, p) => conversationMessages(tx, p.id, new URL(req.url)));
