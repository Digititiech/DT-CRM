import { api, contactOut, findContact } from "@/lib/integrations/api";

export const dynamic = "force-dynamic";
export const GET = api("contacts:read", async ({ tx }, _req, p) => contactOut(await findContact(tx, { contact_id: p.id })));
