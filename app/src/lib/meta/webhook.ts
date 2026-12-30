import { createHash, createHmac, timingSafeEqual } from "node:crypto";

type Json = Record<string, unknown>;
export type MetaObject = "page" | "instagram" | "whatsapp_business_account";
export type MetaEvent = {
  /** The same for every repeat of the same event, so it is handled once. */
  key: string;
  object: MetaObject;
  /** The page, Instagram account or WhatsApp phone number it is about. */
  assetId: string;
  type: "message" | "echo" | "read" | "delivery" | "reaction" | "postback" | "comment" | "mention" | "status" | "template" | "other";
  payload: Json;
};

/** Meta signs the raw body with the app secret: X-Hub-Signature-256: sha256=<hex>. */
export function validSignature(raw: string, header: string | null, secret: string) {
  const got = /^sha256=([0-9a-f]{64})$/i.exec(header ?? "")?.[1];
  if (!got || !secret) return false;
  return timingSafeEqual(Buffer.from(got, "hex"), createHmac("sha256", secret).update(raw, "utf8").digest());
}

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const id = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v) : "");
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 40);

function messaging(object: MetaObject, assetId: string, m: Json): MetaEvent {
  const from = id(obj(m.sender).id);
  const msg = obj(m.message), read = obj(m.read), del = obj(m.delivery), re = obj(m.reaction), post = obj(m.postback);
  const make = (type: MetaEvent["type"], key: string): MetaEvent => ({ key: `${object}:${assetId}:${type}:${key}`, object, assetId, type, payload: m });
  if (id(msg.mid)) {
    const type = msg.is_echo === true ? "echo" : "message";
    // An edit or a withdrawal carries the message's own id: it is news, not a repeat.
    return make(type, msg.is_deleted === true ? `${id(msg.mid)}:deleted` : id(msg.mid));
  }
  if (m.reaction) return make("reaction", `${from}:${id(re.mid)}:${id(re.action)}:${id(re.emoji)}:${id(m.timestamp)}`);
  if (m.postback) return make("postback", id(post.mid) || `${from}:${id(m.timestamp)}:${digest(post)}`);
  if (m.read) return make("read", `${from}:${id(read.mid) || id(read.watermark)}`);
  if (m.delivery) return make("delivery", `${from}:${id(del.watermark)}:${digest(del.mids ?? "")}`);
  return make("other", digest(m));
}

function change(object: MetaObject, entryId: string, c: Json): MetaEvent[] {
  const v = obj(c.value), field = id(c.field);
  if (object === "whatsapp_business_account") {
    const phone = id(obj(v.metadata).phone_number_id) || entryId;
    const about = { metadata: v.metadata, contacts: v.contacts };
    const make = (type: MetaEvent["type"], key: string, payload: Json): MetaEvent => ({ key: `whatsapp:${phone}:${type}:${key}`, object, assetId: phone, type, payload });
    if (field === "messages") {
      return [
        ...arr(v.messages).map((m) => make("message", id(m.id) || digest(m), { ...about, message: m })),
        ...arr(v.statuses).map((x) => make("status", `${id(x.id)}:${id(x.status)}`, { ...about, status: x })),
      ];
    }
    return [make(field.startsWith("message_template") ? "template" : "other", digest([field, v]), { field, value: v })];
  }
  const make = (type: MetaEvent["type"], key: string): MetaEvent => ({ key: `${object}:${entryId}:${type}:${key}`, object, assetId: entryId, type, payload: { field, value: v } });
  if (object === "instagram" && (field === "comments" || field === "live_comments")) return [make("comment", id(v.id) || digest(v))];
  if (object === "page" && field === "feed" && id(v.item) === "comment") {
    const verb = id(v.verb) || "add";
    // Adding happens once; an edit or a hide may happen again and each counts.
    return [make("comment", verb === "add" ? id(v.comment_id) || digest(v) : `${id(v.comment_id)}:${verb}:${digest(v)}`)];
  }
  if (field === "mentions" || field === "mention") return [make("mention", id(v.comment_id) || digest(v))];
  return [make("other", digest([field, v]))];
}

/** One delivery may carry many events for many assets: each is stored and handled on its own. Null when it is not from a product we use. */
export function splitWebhook(body: unknown): MetaEvent[] | null {
  const b = obj(body);
  if (b.object !== "page" && b.object !== "instagram" && b.object !== "whatsapp_business_account") return null;
  const object = b.object;
  return arr(b.entry).flatMap((e) => {
    const entryId = id(e.id);
    // `standby`: another app holds the conversation. It is not ours to answer, so it is kept as "other".
    return [
      ...arr(e.messaging).map((m) => messaging(object, entryId, m)),
      ...arr(e.standby).map((m): MetaEvent => ({ key: `${object}:${entryId}:other:${digest(m)}`, object, assetId: entryId, type: "other", payload: { standby: m } })),
      ...arr(e.changes).flatMap((c) => change(object, entryId, c)),
    ];
  });
}

export const assetKind = (o: MetaObject) => (o === "whatsapp_business_account" ? "whatsapp" : o);
