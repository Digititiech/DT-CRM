import { api, ApiError } from "@/lib/integrations/api";
import { cancelWaitingTx, waitingTx, type WaitingPick } from "@/lib/automation/waiting";

export const dynamic = "force-dynamic";

export const GET = api("conversations:read", async ({ tx }) => {
  const items = await waitingTx(tx);
  return { total: items.reduce((n, x) => n + x.count, 0), items: items.map((x) => ({ number_id: x.numberId, number: x.number, origin: x.origin, count: x.count, first_at: x.first, last_at: x.last, sample: x.sample })) };
});
/** Only what is asked for by name: ?origin=api, ?number_id=… or ?all=true. */
export const DELETE = api("messages:send", async ({ tx }, req) => {
  const q = new URL(req.url).searchParams;
  const numberId = q.get("number_id"), origin = q.get("origin");
  if (!numberId && !origin && q.get("all") !== "true") throw new ApiError(422, "invalid", "choose origin, number_id or all=true");
  if (numberId && !/^[0-9a-f-]{36}$/.test(numberId)) throw new ApiError(422, "invalid", "number_id is not an id");
  if (origin && !["automation", "api", "finance"].includes(origin)) throw new ApiError(422, "invalid", "origin must be automation, api or finance");
  return { cancelled: await cancelWaitingTx(tx, { numberId, origin: origin as WaitingPick["origin"] }, null, "api") };
});
