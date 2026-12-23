/**
 * Pure mapping from GoHighLevel records to DT-CRM shapes. No I/O here, so it
 * is easy to test. Field and pipeline names come from the client's account
 * (read 2026-12-23, see docs/parity-checklist.md).
 */
import { abandonedReasons, defaultContactFields, defaultTypes, type FieldDef } from "@/lib/work/defaults";

export const ACTIVE_DAYS = 90;

export function normPhone(p: unknown): string | null {
  if (typeof p !== "string") return null;
  const d = p.replace(/\D/g, "").replace(/^00/, "");
  if (d.length < 8 || d.length > 15) return null;
  // Local UAE numbers written as 05xxxxxxxx
  if (/^05\d{8}$/.test(d)) return `971${d.slice(1)}`;
  return d;
}

export const isPhoneTag = (t: string) => /^\+?\d{8,15}$/.test(t.trim());

const lower = (s: string) => s.trim().toLowerCase();

/** Match a GHL option label like "Maid / خادمة" to one of our option values. */
export function matchOption(f: FieldDef, raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  const v = lower(String(raw));
  for (const o of f.options ?? []) {
    const cands = [o.value, o.labelEn, o.labelAr].map(lower);
    if (cands.includes(v)) return o.value;
    const parts = v.split("/").map((x) => x.trim());
    if (parts.some((p) => cands.includes(p))) return o.value;
  }
  return null;
}

/** GHL custom-field name (as configured in their account) → our field key. */
const fieldAliases: Record<string, string> = {
  profession: "profession",
  "maid name": "worker_name",
  "leads_interest _level": "interest_level",
  "lead interest rate": "interest_level",
  "contract expiration": "contract_expiration",
  "reference number": "reference_number",
  remarks: "remarks",
  "country status": "country_status",
  "transaction required": "transactions",
  "cc_form_leads_source": "lead_source",
  contacting_type: "contacting_type",
  "amount transferred": "amount_transferred",
  "amount refunded": "amount_refunded",
  "refund reason": "refund_reason",
  "complaint type": "complaint_type",
  "complaint notes": "complaint_notes",
  "complaint note": "complaint_notes",
  "client notes": "notes",
  "ملاحظات": "notes",
};

export type GhlCustomValue = { id: string; value?: unknown; field_value?: unknown; fieldValue?: unknown };

/**
 * Maps GHL custom values onto our fields. Known fields are converted; everything
 * else is kept verbatim under "ghl:<field name>" so nothing is lost.
 */
export function mapCustomValues(values: GhlCustomValue[] | undefined, fieldNames: Map<string, string>, ourFields: FieldDef[]) {
  const out: Record<string, unknown> = {};
  for (const cv of values ?? []) {
    const raw = cv.value ?? cv.field_value ?? cv.fieldValue;
    if (raw == null || raw === "" || (Array.isArray(raw) && raw.length === 0)) continue;
    const name = fieldNames.get(cv.id) ?? cv.id;
    const key = fieldAliases[lower(name)];
    const f = key ? ourFields.find((x) => x.key === key) : undefined;
    if (!f) {
      out[`ghl:${name}`] = raw;
      continue;
    }
    if (f.type === "select") {
      const m = matchOption(f, Array.isArray(raw) ? raw[0] : raw);
      if (m) out[f.key] = m;
      else out[`ghl:${name}`] = raw;
    } else if (f.type === "multiselect") {
      const arr = (Array.isArray(raw) ? raw : String(raw).split(",")).map((x) => matchOption({ ...f, type: "select" }, x)).filter(Boolean);
      if (arr.length) out[f.key] = arr;
      else out[`ghl:${name}`] = raw;
    } else if (f.type === "money" || f.type === "number") {
      const n = Number(String(raw).replace(/[^\d.-]/g, ""));
      if (Number.isFinite(n)) out[f.key] = n;
    } else if (f.type === "file") {
      out[`ghl:${name}`] = raw; // file links stay as references
    } else if (f.type === "date") {
      const d = new Date(typeof raw === "number" ? raw : String(raw));
      if (!Number.isNaN(d.getTime())) out[f.key] = d.toISOString().slice(0, 10);
    } else {
      out[f.key] = Array.isArray(raw) ? raw.join(", ") : String(raw);
    }
  }
  return out;
}

export const contactFields = defaultContactFields;

/* ---------- pipelines → ticket types ---------- */

export type StageTarget = { typeKey: string; stage: string; data?: Record<string, unknown> } | null;

const sl = (s: string) => lower(s).replace(/\s+/g, " ");

/** Where a GHL opportunity lands, given its pipeline and stage names. */
export function mapPipelineStage(pipeline: string, stage: string): StageTarget {
  const p = sl(pipeline);
  const st = sl(stage);
  if (p.startsWith("client with owner")) return null; // becomes the owner/follower relation
  if (p === "call center") {
    if (st.startsWith("sales")) return { typeKey: "sales_request", stage: "new_orders" };
    if (st.startsWith("complain")) return { typeKey: "complaint", stage: "new" };
    if (st === "vip") return { typeKey: "vip_request", stage: "new_vip" };
    if (st.startsWith("general")) return { typeKey: "general_inquiry", stage: "open" };
  }
  if (p === "sales manager") {
    if (st.startsWith("new")) return { typeKey: "sales_request", stage: "new_orders" };
    if (st.startsWith("my")) return { typeKey: "sales_request", stage: "my_orders" };
    if (st.startsWith("pending")) return { typeKey: "sales_request", stage: "pending_orders" };
  }
  if (p.startsWith("vip")) {
    const map: Record<string, string> = { "new vip": "new_vip", "fund transferred": "fund_transferred", processing: "processing", completed: "completed" };
    return { typeKey: "vip_request", stage: map[st] ?? "new_vip" };
  }
  if (p.startsWith("refunds")) return { typeKey: "refund", stage: st === "paid" ? "paid" : "pending" };
  const complaintStage = (s: string) =>
    s.startsWith("new") ? "new" : s.startsWith("with manager") ? "with_manager" : s.startsWith("pending") ? "pending" : s.startsWith("un") ? "unsolved" : s.startsWith("solved") ? "solved" : s.startsWith("closed") ? "closed" : "new";
  if (p.startsWith("notes & complaints") || p.startsWith("notes and complaints")) return { typeKey: "complaint", stage: complaintStage(st) };
  const cat = p.startsWith("sales complain") ? "sales" : p.startsWith("admin complain") ? "admin" : p.startsWith("general complain") ? "general" : null;
  if (cat) return { typeKey: "complaint", stage: complaintStage(st), data: { category: cat } };
  return null;
}

export function statusOf(s: unknown): "open" | "won" | "lost" | "abandoned" {
  return s === "won" || s === "lost" || s === "abandoned" ? s : "open";
}

/** GHL abandoned reason text → one of our reasons (prefix match), else "other". */
export function abandonedReasonOf(text: unknown): string | null {
  if (typeof text !== "string" || !text.trim()) return null;
  return abandonedReasons.find((r) => text.includes(r)) ?? text.trim();
}

export function isActive(lastActivity: Date, now = new Date(), days = ACTIVE_DAYS) {
  return now.getTime() - lastActivity.getTime() < days * 24 * 3600 * 1000;
}

export const typeFields = (key: string) => defaultTypes.find((t) => t.key === key)?.fields ?? [];

/* ---------- messages ---------- */

export function mediaKindOf(url: string): "image" | "video" | "audio" | "document" {
  const ext = url.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
  if (["jpg", "jpeg", "png", "webp", "gif"].includes(ext)) return "image";
  if (["mp4", "mov", "3gp"].includes(ext)) return "video";
  if (["ogg", "opus", "mp3", "m4a", "aac", "wav"].includes(ext)) return "audio";
  return "document";
}

export type GhlMessage = {
  id: string;
  contactId?: string;
  direction?: string;
  body?: string;
  attachments?: string[];
  dateAdded?: string;
  messageType?: string;
  status?: string;
  userId?: string | null;
};

/** One GHL message → zero or more rows (attachments become their own rows). */
export function mapMessage(m: GhlMessage) {
  const at = m.dateAdded ? new Date(m.dateAdded) : new Date();
  const direction = m.direction === "outbound" ? ("out" as const) : ("in" as const);
  const rows: { externalId: string; direction: "in" | "out"; kind: string; body: string | null; mediaPath: string | null; status: string; createdAt: Date }[] = [];
  const atts = (m.attachments ?? []).filter((u) => typeof u === "string" && /^https:\/\//.test(u));
  atts.forEach((url, i) =>
    rows.push({
      externalId: `ghl:${m.id}:${i}`,
      direction,
      kind: mediaKindOf(url),
      body: i === 0 && m.body ? m.body : null,
      mediaPath: `url:${url}`,
      status: direction === "out" ? "sent" : "received",
      createdAt: at,
    }),
  );
  if (!atts.length && m.body)
    rows.push({ externalId: `ghl:${m.id}`, direction, kind: "text", body: m.body, mediaPath: null, status: direction === "out" ? "sent" : "received", createdAt: at });
  return rows;
}
