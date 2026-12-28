import { api, body } from "@/lib/integrations/api";
import { getFormApi, patchForm } from "@/lib/integrations/api-forms";

export const dynamic = "force-dynamic";
export const GET = api("forms:read", ({ tx }, _req, p) => getFormApi(tx, p.id));
export const PATCH = api("forms:write", async ({ tx }, req, p) => patchForm(tx, p.id, await body(req)));
