import { createHmac, timingSafeEqual } from "node:crypto";
import {
  type DeviceStatus,
  type InboundEvent,
  type MediaKind,
  type MessagingProvider,
  type OutgoingMedia,
  type SendOptions,
  WebhookSignatureError,
} from "./types";

/** "971501234567@s.whatsapp.net" -> "971501234567"; groups/broadcasts -> null */
export function phoneFromJid(jid: string | undefined | null): string | null {
  if (!jid) return null;
  const [user, server] = jid.split("@");
  if (server && server !== "s.whatsapp.net" && server !== "c.us") return null;
  const digits = (user ?? "").split(":")[0].replace(/\D/g, "");
  return digits.length >= 7 ? digits : null;
}

export function verifySignature(rawBody: string | Buffer, header: string | null, secret: string): boolean {
  if (!header || !header.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const got = header.slice("sha256=".length);
  if (got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got, "hex"), Buffer.from(expected, "hex"));
}

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" && v.length ? v : null);

function mediaOf(p: Json): { kind: MediaKind; ref: string; filename?: string } | null {
  const kinds: [string, MediaKind][] = [
    ["image", "image"],
    ["video", "video"],
    ["audio", "audio"],
    ["document", "document"],
    ["sticker", "image"],
  ];
  for (const [key, kind] of kinds) {
    const v = p[key];
    if (!v) continue;
    if (typeof v === "string") return { kind, ref: v };
    if (typeof v === "object") {
      const o = v as Json;
      const ref = str(o.path) ?? str(o.url);
      if (ref) return { kind, ref, filename: str(o.filename) ?? undefined };
    }
  }
  return null;
}

/** Verify and normalise one GOWA webhook request. */
export function parseGowaWebhook(rawBody: string, signature: string | null, secret: string): InboundEvent {
  if (!verifySignature(rawBody, signature, secret)) throw new WebhookSignatureError("bad signature");
  const env = JSON.parse(rawBody) as Json;
  const event = str(env.event) ?? "";
  const deviceId = str(env.session_id);
  const devicePhone = phoneFromJid(str(env.device_id));
  const p = (env.payload ?? {}) as Json;

  if (event === "message") {
    const chat = str(p.chat_id);
    const contactPhone = phoneFromJid(chat);
    if (!contactPhone) return { type: "ignored", reason: "not a one-to-one chat" };
    const id = str(p.id);
    if (!id) return { type: "ignored", reason: "no message id" };
    const ts = str(p.timestamp);
    return {
      type: "message",
      deviceId,
      devicePhone,
      externalId: id,
      contactPhone,
      contactName: str(p.from_name) ?? str(p.sender_display_name),
      fromMe: p.is_from_me === true,
      at: ts ? new Date(ts) : new Date(),
      body: str(p.body),
      media: mediaOf(p),
    };
  }
  if (event === "message.ack") {
    const ids = Array.isArray(p.ids) ? (p.ids.filter((x) => typeof x === "string") as string[]) : [];
    const rt = str(p.receipt_type);
    if (!ids.length || (rt !== "delivered" && rt !== "read")) return { type: "ignored", reason: "ack without ids" };
    return { type: "ack", deviceId, devicePhone, externalIds: ids, status: rt };
  }
  if (event === "device.logged_out") {
    return { type: "logged_out", deviceId, devicePhone, reason: str(p.reason) ?? "logged out" };
  }
  return { type: "ignored", reason: `event ${event}` };
}

/** GOWA REST client. Runs on the internal network; basic auth is mandatory. */
export class GowaProvider implements MessagingProvider {
  constructor(
    private baseUrl: string,
    private basicAuth: string, // "user:pass"
    private fetchImpl: typeof fetch = fetch,
  ) {}

  private headers(deviceId?: string, extra: Record<string, string> = {}) {
    const h: Record<string, string> = {
      Authorization: `Basic ${Buffer.from(this.basicAuth).toString("base64")}`,
      ...extra,
    };
    if (deviceId) h["X-Device-Id"] = deviceId;
    return h;
  }

  private async call(path: string, init: RequestInit & { deviceId?: string } = {}): Promise<Json> {
    const { deviceId, headers, ...rest } = init;
    const res = await this.fetchImpl(`${this.baseUrl}${path}`, {
      ...rest,
      headers: { ...this.headers(deviceId), ...(headers as Record<string, string>) },
    });
    const text = await res.text();
    let body: Json = {};
    try {
      body = text ? (JSON.parse(text) as Json) : {};
    } catch {
      body = { message: text };
    }
    if (!res.ok) throw new Error(`GOWA ${path} ${res.status}: ${String(body.message ?? "")}`);
    return body;
  }

  private jid(phone: string) {
    return `${phone.replace(/\D/g, "")}@s.whatsapp.net`;
  }

  async createDevice(deviceId: string, webhook: { url: string; secret: string }) {
    await this.call("/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        device_id: deviceId,
        webhook_url: webhook.url,
        webhook_secret: webhook.secret,
        webhook_events: "message,message.ack,device.logged_out",
      }),
    });
  }

  async deleteDevice(deviceId: string) {
    await this.call(`/devices/${encodeURIComponent(deviceId)}`, { method: "DELETE" });
  }

  async getLoginQr(deviceId: string) {
    const r = await this.call(`/devices/${encodeURIComponent(deviceId)}/login`, { method: "GET" });
    const results = (r.results ?? {}) as Json;
    const link = str(results.qr_link);
    if (!link) throw new Error("GOWA returned no QR");
    // The link points at GOWA's own host; fetch it through the internal URL.
    const url = new URL(link, this.baseUrl);
    const internal = new URL(url.pathname + url.search, this.baseUrl);
    const img = await this.fetchImpl(internal, { headers: this.headers() });
    if (!img.ok) throw new Error(`GOWA QR image ${img.status}`);
    return {
      qrImage: Buffer.from(await img.arrayBuffer()),
      validForSeconds: typeof results.qr_duration === "number" ? results.qr_duration : 30,
    };
  }

  async getStatus(deviceId: string): Promise<DeviceStatus> {
    const r = await this.call(`/devices/${encodeURIComponent(deviceId)}/status`, { method: "GET" });
    const results = (r.results ?? {}) as Json;
    return {
      connected: results.is_connected === true,
      loggedIn: results.is_logged_in === true,
      phone: phoneFromJid(str(results.jid)) ?? undefined,
    };
  }

  async logout(deviceId: string) {
    await this.call(`/devices/${encodeURIComponent(deviceId)}/logout`, { method: "POST" });
  }

  async sendText(deviceId: string, toPhone: string, text: string, opts: SendOptions = {}) {
    const r = await this.call("/send/message", {
      method: "POST",
      deviceId,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: this.jid(toPhone),
        message: text,
        ...(opts.replyToExternalId ? { reply_message_id: opts.replyToExternalId } : {}),
        ...(opts.forwarded ? { is_forwarded: true } : {}),
      }),
    });
    return { externalId: str(((r.results ?? {}) as Json).message_id) };
  }

  async sendMedia(deviceId: string, toPhone: string, media: OutgoingMedia) {
    const form = new FormData();
    form.set("phone", this.jid(toPhone));
    if (media.caption && media.kind !== "audio") form.set("caption", media.caption);
    const field = media.kind === "document" ? "file" : media.kind;
    form.set(field, new Blob([new Uint8Array(media.data)], { type: media.mime }), media.filename);
    const path = media.kind === "document" ? "/send/file" : `/send/${media.kind}`;
    const r = await this.call(path, { method: "POST", deviceId, body: form });
    return { externalId: str(((r.results ?? {}) as Json).message_id) };
  }

  async fetchMedia(ref: string) {
    // Refs are GOWA paths ("statics/media/...") or absolute URLs it reported.
    const url = /^https?:\/\//.test(ref) ? new URL(ref) : new URL(`/${ref.replace(/^\/+/, "")}`, this.baseUrl);
    const internal = new URL(url.pathname + url.search, this.baseUrl);
    if (!internal.pathname.startsWith("/statics/")) throw new Error("refusing non-media path");
    const res = await this.fetchImpl(internal, { headers: this.headers() });
    if (!res.ok) throw new Error(`GOWA media ${res.status}`);
    return { data: Buffer.from(await res.arrayBuffer()), mime: res.headers.get("content-type") ?? "application/octet-stream" };
  }
}

export function gowaFromEnv(): GowaProvider {
  const url = process.env.GOWA_URL;
  const auth = process.env.GOWA_BASIC_AUTH;
  if (!url || !auth) throw new Error("GOWA_URL and GOWA_BASIC_AUTH must be set");
  return new GowaProvider(url, auth);
}
