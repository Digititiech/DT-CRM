import { api, body } from "@/lib/integrations/api";
import { personalLink } from "@/lib/integrations/api-forms";

export const dynamic = "force-dynamic";
export const POST = api("forms:write", async ({ tx }, req, p) => personalLink(tx, p.id, await body(req)));
