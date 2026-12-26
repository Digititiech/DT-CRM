import { api, body } from "@/lib/integrations/api";
import { tagContact } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const POST = api("contacts:write", async ({ tx }, req, p) => tagContact(tx, p.id, await body(req), true));
export const DELETE = api("contacts:write", async ({ tx }, req, p) => tagContact(tx, p.id, await body(req), false));
