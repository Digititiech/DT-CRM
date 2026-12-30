import { timingSafeEqual } from "node:crypto";
import { metaAppSecret, metaAppStatus } from "@/lib/meta/app";
import { storeEvents } from "@/lib/meta/queue";
import { splitWebhook, validSignature } from "@/lib/meta/webhook";

export const dynamic = "force-dynamic";

/** Meta checks the address once, with the token the platform admin copied from our settings. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const want = Buffer.from((await metaAppStatus())?.verifyToken ?? ""), got = Buffer.from(q.get("hub.verify_token") ?? "");
  if (q.get("hub.mode") !== "subscribe" || !want.length || want.length !== got.length || !timingSafeEqual(want, got)) return new Response("forbidden", { status: 403 });
  return new Response(q.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
}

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
