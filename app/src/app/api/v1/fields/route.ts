import { api, body } from "@/lib/integrations/api";
import { createField } from "@/lib/integrations/api-forms";
import { listFields } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("fields:read", ({ tx }) => listFields(tx));
export const POST = api("fields:write", async ({ tx }, req) => createField(tx, await body(req)));
