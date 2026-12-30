import { createHmac, timingSafeEqual } from "node:crypto";
import {
  type DeviceStatus,
  type GroupInfo,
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
  if (!server && !/^\+?[\d\s-]+$/.test(user ?? "")) return null; // a device id, not a phone
  const digits = (user ?? "").split(":")[0].replace(/\D/g, "");
  return digits.length >= 7 ? digits : null;
}

/** Digits of a private WhatsApp id (…@lid), or null. */
export function lidFromJid(jid: string | undefined | null): string | null {
  if (!jid) return null;
  const [user, server] = jid.split("@");
  if (server !== "lid") return null;
  const d = (user ?? "").split(":")[0].replace(/\D/g, "");
  return d.length ? d : null;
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
  // device_id is the receiving JID in some GOWA versions and our device id in others.
  const rawDevice = str(env.device_id);
  const deviceId = str(env.session_id) ?? (rawDevice && !rawDevice.includes("@") ? rawDevice : null);
  const devicePhone = rawDevice?.includes("@") ? phoneFromJid(rawDevice) : null;
  const p = (env.payload ?? {}) as Json;

  if (event === "message") {
    const chat = str(p.chat_id) ?? "";
    if (chat.endsWith("@newsletter") || chat.endsWith("@broadcast") || chat === "status@broadcast") return { type: "ignored", reason: "not a chat" };
    if (chat.endsWith("@g.us")) {
      const id = str(p.id);
      if (!id) return { type: "ignored", reason: "no message id" };
      const ts = str(p.timestamp);
      const fromMe = p.is_from_me === true;
      return {
        type: "message",
        deviceId,
        devicePhone,
        externalId: id,
        contactPhone: chat.split(":")[0],
        contactLid: null,
        contactName: null,
        fromMe,
        at: ts ? new Date(ts) : new Date(),
        body: str(p.body),
        media: mediaOf(p),
        group: { jid: chat.split(":")[0] },
        senderPhone: fromMe ? null : phoneFromJid(str(p.from)),
        senderName: fromMe ? null : str(p.sender_display_name) ?? str(p.from_name),
      };
    }
    const fromMe = p.is_from_me === true;
    // WhatsApp may address a chat by phone (…@s.whatsapp.net) or by private id (…@lid).
    // For a message from the customer, the sender fields often carry the other form.
    const contactPhone = phoneFromJid(chat) ?? (fromMe ? null : phoneFromJid(str(p.from)));
    const contactLid = lidFromJid(chat) ?? (fromMe ? null : lidFromJid(str(p.from_lid)) ?? lidFromJid(str(p.from)));
    if (!contactPhone && !contactLid) return { type: "ignored", reason: `unreadable chat id (${chat.split("@")[1] ?? "none"})` };
    const id = str(p.id);
    if (!id) return { type: "ignored", reason: "no message id" };
    const ts = str(p.timestamp);
    return {
      type: "message",
      deviceId,
      devicePhone,
      externalId: id,
      contactPhone,
      contactLid,
      contactName: str(p.from_name) ?? str(p.sender_display_name),
      fromMe,
      at: ts ? new Date(ts) : new Date(),
      body: str(p.body),
      media: mediaOf(p),
    };
  }
  if (event === "message.ack") {
    const ids = Array.isArray(p.ids) ? (p.ids.filter((x) => typeof x === "string") as string[]) : [];
    const rt = str(p.receipt_type);
    // "read-self": read on the number's own phone. "played": a voice note was listened to, so it was read too.
    const status = rt === "delivered" ? "delivered" : rt === "read" || rt === "read-self" || rt === "played" ? "read" : null;
    if (!ids.length || !status) return { type: "ignored", reason: "ack without ids" };
    const ts = str(env.timestamp) ?? str(p.timestamp);
    const at = ts ? new Date(ts) : new Date();
    return { type: "ack", deviceId, devicePhone, externalIds: ids, status, at: Number.isNaN(at.getTime()) ? new Date() : at };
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
    if (phone.endsWith("@g.us")) return phone; // a group
    return `${phone.replace(/\D/g, "")}@s.whatsapp.net`;
  }

  private group(g: Json): GroupInfo | null {
    const jid = str(g.JID) ?? str(g.jid) ?? str(g.group_id);
    if (!jid) return null;
    const raw = (Array.isArray(g.Participants) ? g.Participants : Array.isArray(g.participants) ? g.participants : []) as Json[];
    const members = raw.map((m) => {
      const mj = str(m.JID) ?? str(m.jid) ?? "";
      const pn = str(m.PhoneNumber) ?? str(m.phone_number);
      return { jid: mj, phone: phoneFromJid(pn) ?? phoneFromJid(mj), name: str(m.DisplayName) ?? str(m.display_name), admin: m.IsAdmin === true || m.is_admin === true, superAdmin: m.IsSuperAdmin === true || m.is_super_admin === true };
    });
    return { jid, name: str(g.Name) ?? str(g.name) ?? "", members, count: Number(g.ParticipantCount ?? g.participant_count ?? members.length) || members.length };
  }

  async revokeMessage(deviceId: string, toPhone: string, externalId: string) {
    await this.post(`/message/${encodeURIComponent(externalId)}/revoke`, deviceId, { phone: this.jid(toPhone) });
  }

  async markRead(deviceId: string, chat: string, externalId: string) {
    await this.post(`/message/${encodeURIComponent(externalId)}/read`, deviceId, { phone: this.jid(chat) });
  }

  async listGroups(deviceId: string) {
    const r = await this.call("/user/my/groups", { method: "GET", deviceId });
    const res = (r.results ?? {}) as Json;
    const data = (Array.isArray(res.data) ? res.data : Array.isArray(r.results) ? r.results : []) as Json[];
    return data.map((g) => this.group(g)).filter((g): g is GroupInfo => !!g);
  }

  async groupInfo(deviceId: string, groupJid: string) {
    const r = await this.call(`/group/info?group_id=${encodeURIComponent(groupJid)}`, { method: "GET", deviceId });
    const res = (r.results ?? {}) as Json;
    return this.group((res.data as Json | undefined) ?? res);
  }

  private async post(path: string, deviceId: string, body: Json) {
    await this.call(path, { method: "POST", deviceId, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }

  async groupParticipants(deviceId: string, groupJid: string, action: "add" | "remove" | "promote" | "demote", phones: string[]) {
    const path = action === "add" ? "/group/participants" : `/group/participants/${action}`;
    await this.post(path, deviceId, { group_id: groupJid, participants: phones.map((p) => p.replace(/\D/g, "")) });
  }

  async groupRename(deviceId: string, groupJid: string, name: string) {
    await this.post("/group/name", deviceId, { group_id: groupJid, name: name.slice(0, 25) });
  }

  async groupLeave(deviceId: string, groupJid: string) {
    await this.post("/group/leave", deviceId, { group_id: groupJid });
  }

  async groupInviteLink(deviceId: string, groupJid: string, reset = false) {
    const r = await this.call(`/group/invite-link?group_id=${encodeURIComponent(groupJid)}${reset ? "&reset=true" : ""}`, { method: "GET", deviceId });
    const res = (r.results ?? {}) as Json;
    return str(res.invite_link) ?? str(res.link) ?? str(r.results);
  }

  async groupCreate(deviceId: string, title: string, phones: string[]) {
    const r = await this.call("/group", { method: "POST", deviceId, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: title.slice(0, 25), participants: phones.map((p) => p.replace(/\D/g, "")) }) });
    const res = (r.results ?? {}) as Json;
    return str(res.group_id) ?? str(res.jid);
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
    const loggedIn = results.is_logged_in === true;
    let phone = phoneFromJid(str(results.jid)) ?? undefined;
    if (loggedIn && !phone) {
      // Some GOWA versions give the phone only on the device-scoped app status, or the device list.
      const a = await this.call("/app/status", { method: "GET", deviceId }).catch(() => ({}) as Json);
      phone = phoneFromJid(str(((a.results ?? {}) as Json).jid)) ?? undefined;
      if (!phone) phone = (await this.listDevices().catch(() => [])).find((d) => d.deviceId === deviceId)?.phone ?? undefined;
    }
    return { connected: results.is_connected === true, loggedIn, phone };
  }

  async listDevices() {
    const r = await this.call("/devices", { method: "GET" });
    const res = r.results as unknown;
    const list = (Array.isArray(res) ? res : Array.isArray((res as Json | undefined)?.devices) ? (res as Json).devices : Array.isArray((res as Json | undefined)?.data) ? (res as Json).data : []) as Json[];
    return list
      .map((d) => {
        const id = str(d.device_id) ?? str(d.id) ?? str(d.session_id);
        // the signed-in JID may sit under different names across versions
        const jid = str(d.jid) ?? str(d.phone_jid) ?? str(d.user_jid) ?? Object.values(d).map((v) => str(v)).find((v) => v?.endsWith("@s.whatsapp.net")) ?? null;
        return id ? { deviceId: id, phone: phoneFromJid(jid) } : null;
      })
      .filter((x): x is { deviceId: string; phone: string | null } => !!x);
  }

  async listChats(deviceId: string, offset: number, limit: number) {
    const r = await this.call(`/chats?limit=${limit}&offset=${offset}`, { method: "GET", deviceId });
    const res = (r.results ?? {}) as Json;
    const data = Array.isArray(res.data) ? (res.data as Json[]) : [];
    const total = Number((res.pagination as Json | undefined)?.total ?? data.length);
    return {
      total,
      chats: data
        .map((c) => ({ jid: str(c.jid) ?? "", name: str(c.name), lastMessageAt: str(c.last_message_time) ? new Date(str(c.last_message_time)!) : null }))
        .filter((c) => c.jid),
    };
  }

  async listChatMessages(deviceId: string, chatJid: string, offset: number, limit: number) {
    const r = await this.call(`/chat/${encodeURIComponent(chatJid)}/messages?limit=${limit}&offset=${offset}`, { method: "GET", deviceId });
    const res = (r.results ?? {}) as Json;
    const data = Array.isArray(res.data) ? (res.data as Json[]) : [];
    const total = Number((res.pagination as Json | undefined)?.total ?? data.length);
    const kinds: Record<string, MediaKind> = { image: "image", video: "video", audio: "audio", ptt: "audio", document: "document", sticker: "image" };
    return {
      total,
      messages: data
        .filter((m) => str(m.id))
        .map((m) => {
          const mt = str(m.media_type);
          const url = str(m.url);
          return {
            id: str(m.id)!,
            senderJid: str(m.sender_jid),
            fromMe: m.is_from_me === true,
            at: str(m.timestamp) ? new Date(str(m.timestamp)!) : new Date(),
            body: str(m.content),
            media: mt && url ? { kind: kinds[mt] ?? "document", ref: url, filename: str(m.filename) ?? undefined } : null,
          };
        }),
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

  async sendMedia(deviceId: string, toPhone: string, media: OutgoingMedia, opts: SendOptions = {}) {
    const form = new FormData();
    form.set("phone", this.jid(toPhone));
    if (media.caption && media.kind !== "audio") form.set("caption", media.caption);
    const field = media.kind === "document" ? "file" : media.kind;
    if (opts.replyToExternalId) form.set("reply_message_id", opts.replyToExternalId);
    let type = media.mime;
    if (media.kind === "audio") {
      // GOWA turns a voice note into the OGG/Opus WhatsApp wants, reading the real type from the file itself, but
      // refuses a declared type that is not on its list: "audio/webm;codecs=opus", which Chrome records, is not.
      if (media.voice) form.set("ptt", "true");
      type = type.split(";")[0].trim().toLowerCase();
      if (!/^audio\/(aac|amr|flac|m4a|mp3|mp4|mpeg|ogg|wav|x-wav)$/.test(type)) type = "audio/mp4";
    }
    form.set(field, new Blob([new Uint8Array(media.data)], { type }), media.filename);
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
