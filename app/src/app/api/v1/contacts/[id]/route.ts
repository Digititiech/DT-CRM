import { api, body } from "@/lib/integrations/api";
import { contactDetail, deleteContact, patchContact } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("contacts:read", ({ tx }, _req, p) => contactDetail(tx, p.id));
export const PATCH = api("contacts:write", async ({ tx }, req, p) => patchContact(tx, p.id, await body(req)));
export const DELETE = api("contacts:delete", ({ tx, companyId }, _req, p) => deleteContact(tx, companyId, p.id));
