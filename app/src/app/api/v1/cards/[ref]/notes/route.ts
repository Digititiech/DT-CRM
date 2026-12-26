import { api, body } from "@/lib/integrations/api";
import { addCardNote, cardNotes } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("notes:read", ({ tx }, _req, p) => cardNotes(tx, p.ref));
export const POST = api("notes:write", async ({ tx }, req, p) => addCardNote(tx, p.ref, await body(req)));
