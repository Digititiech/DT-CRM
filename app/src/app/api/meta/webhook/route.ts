import { metaAppSecret } from "@/lib/meta/app";
import { storeEvents } from "@/lib/meta/queue";
import { answerCheck } from "@/lib/meta/setup";
import { splitWebhook, validSignature } from "@/lib/meta/webhook";

export const dynamic = "force-dynamic";

/** Meta checks the address with the token the platform admin copied from our settings (lib/meta/setup.ts). */
export const GET = (req: Request) => answerCheck(req);

/** Checks the signature, stores, answers. The worker does the rest, so Meta never waits for us. */
export async function POST(req: Request) {
  const raw = await req.text();
  const secret = await metaAppSecret();
  if (!secret || !validSignature(raw, req.headers.get("x-hub-signature-256"), secret)) return new Response("bad signature", { status: 401 });
  let events;
  try {
    events = splitWebhook(JSON.parse(raw));
  } catch {
    return new Response("bad request", { status: 400 });
  }
  // If storing fails the answer is an error and Meta sends it again.
  if (events?.length) await storeEvents(events);
  return Response.json({ ok: true });
}
