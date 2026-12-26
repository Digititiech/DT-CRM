import { api, body, cardOut, getCard, updateCard } from "@/lib/integrations/api";

export const dynamic = "force-dynamic";
export const GET = api("cards:read", async ({ tx }, _req, p) => {
  const { w, type } = await getCard(tx, p.ref);
  return cardOut(w, type.key);
});
/** { stage?, status?, reason?, data? }: closing as lost or abandoned may need a reason, as in the app. */
export const PATCH = api("cards:write", async ({ tx }, req, p) => updateCard(tx, p.ref, await body(req)));
