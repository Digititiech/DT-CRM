import { api, body } from "@/lib/integrations/api";
import { patchField } from "@/lib/integrations/api-forms";

export const dynamic = "force-dynamic";
export const PATCH = api("fields:write", async ({ tx }, req, p) => patchField(tx, p.key, await body(req)));
