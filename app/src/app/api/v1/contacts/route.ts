import { api, body, listContacts, upsertContact } from "@/lib/integrations/api";

export const dynamic = "force-dynamic";
/** ?phone= exact match, or ?q= search by name, email or phone; limit (≤100) and offset. */
export const GET = api("contacts:read", ({ tx }, req) => listContacts(tx, new URL(req.url)));
/** Creates a customer, or updates the one with the same phone. */
export const POST = api("contacts:write", async ({ tx }, req) => upsertContact(tx, await body(req)));
