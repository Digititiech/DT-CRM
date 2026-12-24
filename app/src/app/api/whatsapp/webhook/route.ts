import { after } from "next/server";
import { withSystem } from "@/db/client";
import { companyOfNumber } from "@/lib/tenancy";
import { parseGowaWebhook } from "@/lib/messaging/gowa";
import { WebhookSignatureError } from "@/lib/messaging/types";
import { webhookSecret } from "@/lib/messaging";
import { ingestEvent } from "@/lib/inbox/ingest";
import { copyInboundMedia } from "@/lib/inbox/media";

export async function POST(req: Request) {
  const raw = await req.text();
  let ev;
  try {
    ev = parseGowaWebhook(raw, req.headers.get("x-hub-signature-256"), webhookSecret());
  } catch (e) {
    if (e instanceof WebhookSignatureError) return new Response("bad signature", { status: 401 });
    return new Response("bad request", { status: 400 });
  }
  const deviceId = "deviceId" in ev ? ev.deviceId : null;
  const devicePhone = "devicePhone" in ev ? ev.devicePhone : null;
  const companyId = await companyOfNumber(deviceId ?? null, devicePhone ?? null);
  if (ev.type === "ignored") {
    if (!ev.reason.startsWith("event ")) console.warn("webhook ignored:", ev.reason);
    return Response.json({ ok: true, result: "ignored" });
  }
  if (!companyId) {
    console.warn("webhook for an unknown number:", deviceId ? "device id not linked" : "no device id", devicePhone ? "phone not registered" : "no phone");
    return Response.json({ ok: true, result: "unknown_number" });
  }
  const result = await withSystem(companyId, (tx) => ingestEvent(tx, ev));
  if (result.kind === "ignored") console.warn("webhook message not stored:", result.reason);
  if (result.kind === "message" && result.messageId && ev.type === "message" && ev.media) {
    const { ref, filename } = ev.media;
    const id = result.messageId;
    after(() => copyInboundMedia(companyId, id, ref, filename).catch((e) => console.error("media copy failed", id, e)));
  }
  return Response.json({ ok: true, result: result.kind });
}
