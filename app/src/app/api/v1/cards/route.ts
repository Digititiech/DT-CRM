import { api, body, createCard, listCards } from "@/lib/integrations/api";

export const dynamic = "force-dynamic";
/** ?type= workflow key, ?status=, ?contact_id=; limit (≤100) and offset. */
export const GET = api("cards:read", ({ tx }, req) => listCards(tx, new URL(req.url)));
/** { type, contact_id | phone, title?, stage?, data? }: a phone with no customer creates one. */
export const POST = api("cards:write", async ({ tx }, req) => createCard(tx, await body(req)));
