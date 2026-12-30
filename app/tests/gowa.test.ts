import { describe, it, expect } from "vitest";
import { createHmac } from "node:crypto";
import { GowaProvider, parseGowaWebhook, phoneFromJid, verifySignature } from "../src/lib/messaging/gowa";
import { WebhookSignatureError } from "../src/lib/messaging/types";

const secret = "s3cret";
const sign = (body: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

describe("GOWA webhook parsing", () => {
  it("rejects a bad or missing signature", () => {
    const body = JSON.stringify({ event: "message", payload: {} });
    expect(() => parseGowaWebhook(body, "sha256=00", secret)).toThrow(WebhookSignatureError);
    expect(() => parseGowaWebhook(body, null, secret)).toThrow(WebhookSignatureError);
    expect(verifySignature(body, sign(body), secret)).toBe(true);
  });

  it("normalises an incoming text message", () => {
    const body = JSON.stringify({
      event: "message",
      device_id: "971500000009@s.whatsapp.net",
      session_id: "num-1",
      payload: {
        id: "3EB0C1",
        chat_id: "971501112233@s.whatsapp.net",
        from: "971501112233@s.whatsapp.net",
        from_name: "أم خالد",
        timestamp: "2026-12-24T10:00:00Z",
        is_from_me: false,
        body: "السلام عليكم",
      },
    });
    const ev = parseGowaWebhook(body, sign(body), secret);
    expect(ev).toMatchObject({
      type: "message",
      deviceId: "num-1",
      devicePhone: "971500000009",
      externalId: "3EB0C1",
      contactPhone: "971501112233",
      contactName: "أم خالد",
      fromMe: false,
      body: "السلام عليكم",
      media: null,
    });
  });

  it("reads media in path and object forms", () => {
    const base = { id: "m2", chat_id: "971501112233@s.whatsapp.net" };
    const b1 = JSON.stringify({ event: "message", payload: { ...base, image: { path: "statics/media/a.jpeg", caption: "hi" }, body: "hi" } });
    expect(parseGowaWebhook(b1, sign(b1), secret)).toMatchObject({ media: { kind: "image", ref: "statics/media/a.jpeg" }, body: "hi" });
    const b2 = JSON.stringify({ event: "message", payload: { ...base, audio: "statics/media/v.ogg" } });
    expect(parseGowaWebhook(b2, sign(b2), secret)).toMatchObject({ media: { kind: "audio", ref: "statics/media/v.ogg" } });
    const b3 = JSON.stringify({ event: "message", payload: { ...base, document: { url: "https://x/doc.pdf", filename: "عقد.pdf" } } });
    expect(parseGowaWebhook(b3, sign(b3), secret)).toMatchObject({ media: { kind: "document", ref: "https://x/doc.pdf", filename: "عقد.pdf" } });
  });

  it("reads group messages with who wrote them; ignores channels and status", () => {
    const b = JSON.stringify({ event: "message", payload: { id: "g1", chat_id: "120363@g.us", from: "971501112233@s.whatsapp.net", sender_display_name: "سالم", body: "x" } });
    expect(parseGowaWebhook(b, sign(b), secret)).toMatchObject({ type: "message", contactPhone: "120363@g.us", group: { jid: "120363@g.us" }, senderPhone: "971501112233", senderName: "سالم" });
    const c = JSON.stringify({ event: "message", payload: { id: "n1", chat_id: "1203@newsletter", body: "x" } });
    expect(parseGowaWebhook(c, sign(c), secret).type).toBe("ignored");
  });

  it("parses acks and logged-out events", () => {
    const a = JSON.stringify({ event: "message.ack", device_id: "971500000009@s.whatsapp.net", payload: { ids: ["x1"], receipt_type: "read" } });
    expect(parseGowaWebhook(a, sign(a), secret)).toEqual({ type: "ack", deviceId: null, devicePhone: "971500000009", externalIds: ["x1"], status: "read", at: expect.any(Date) });
    const l = JSON.stringify({ event: "device.logged_out", session_id: "num-1", payload: { reason: "logged out from another device" } });
    expect(parseGowaWebhook(l, sign(l), secret)).toMatchObject({ type: "logged_out", deviceId: "num-1", reason: "logged out from another device" });
  });

  it("extracts phones from JIDs", () => {
    expect(phoneFromJid("971501112233:12@s.whatsapp.net")).toBe("971501112233");
    expect(phoneFromJid("123@lid")).toBeNull();
    expect(phoneFromJid("status@broadcast")).toBeNull();
  });
});

describe("GOWA client", () => {
  it("sends text with device header and basic auth", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fake = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return new Response(JSON.stringify({ code: "SUCCESS", results: { message_id: "OUT1" } }), { status: 200 });
    }) as typeof fetch;
    const g = new GowaProvider("http://gowa:3000", "u:p", fake);
    const r = await g.sendText("num-1", "971501112233", "مرحبا");
    expect(r.externalId).toBe("OUT1");
    const h = calls[0].init.headers as Record<string, string>;
    expect(calls[0].url).toBe("http://gowa:3000/send/message");
    expect(h["X-Device-Id"]).toBe("num-1");
    expect(h.Authorization).toBe(`Basic ${Buffer.from("u:p").toString("base64")}`);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ phone: "971501112233@s.whatsapp.net", message: "مرحبا" });
  });

  it("refuses to fetch non-media paths", async () => {
    const g = new GowaProvider("http://gowa:3000", "u:p", (async () => new Response("x")) as typeof fetch);
    await expect(g.fetchMedia("../app/login")).rejects.toThrow();
    await expect(g.fetchMedia("http://evil.example/statics/x")).resolves.toBeDefined(); // re-pointed to the internal host
  });
});

describe("GOWA device list", () => {
  it("maps devices to their signed-in phone, whatever the field is called", async () => {
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ results: [{ device_id: "d1", jid: "971500000001:12@s.whatsapp.net" }, { id: "d2", user: "971500000002@s.whatsapp.net" }, { device_id: "d3" }] }))) as typeof fetch;
    const p = new GowaProvider("http://gowa", "u:p", fetchImpl);
    expect(await p.listDevices()).toEqual([
      { deviceId: "d1", phone: "971500000001" },
      { deviceId: "d2", phone: "971500000002" },
      { deviceId: "d3", phone: null },
    ]);
  });
});

describe("device_id forms", () => {
  it("reads device_id as our device id when it is not a JID", () => {
    const b = JSON.stringify({ event: "message", device_id: "dcaf8269-cef9-4e5e-a5ad-f95203cf09cf", payload: { id: "x1", chat_id: "96899752256@s.whatsapp.net", is_from_me: false, body: "hi" } });
    expect(parseGowaWebhook(b, sign(b), secret)).toMatchObject({ deviceId: "dcaf8269-cef9-4e5e-a5ad-f95203cf09cf", devicePhone: null, contactPhone: "96899752256" });
    expect(phoneFromJid("dcaf8269-cef9-4e5e-a5ad-f95203cf09cf")).toBeNull();
    expect(phoneFromJid("+968 9975 2256")).toBe("96899752256");
  });
});
