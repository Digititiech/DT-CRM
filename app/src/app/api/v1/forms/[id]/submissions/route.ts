import { api } from "@/lib/integrations/api";
import { listSubmissions } from "@/lib/integrations/api-forms";

export const dynamic = "force-dynamic";
export const GET = api("submissions:read", ({ tx }, req, p) => listSubmissions(tx, p.id, new URL(req.url)));
