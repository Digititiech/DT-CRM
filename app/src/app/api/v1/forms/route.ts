import { api, body } from "@/lib/integrations/api";
import { createForm, listFormsApi } from "@/lib/integrations/api-forms";

export const dynamic = "force-dynamic";
export const GET = api("forms:read", ({ tx }) => listFormsApi(tx));
export const POST = api("forms:write", async ({ tx }, req) => createForm(tx, await body(req)));
