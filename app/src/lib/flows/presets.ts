/**
 * Starting points: the steps are ready, the words are not. The program never ships message texts
 * (owner, 2026-12-27), so every text a customer would read is left empty and must be written before publishing.
 */
import type { FlowDef, FlowStep } from "./types";

const st = (id: string, type: FlowStep["type"], w: Record<string, unknown> = {}): FlowStep => ({ id, type, with: w, onError: "stop" });
const opt = (o: Partial<FlowDef["options"]> = {}): FlowDef["options"] => ({ reentry: "always", allowFinance: false, stopOn: [], ...o });
type Preset = { key: string; ar: string; en: string; descAr: string; descEn: string; finance: boolean; time?: boolean; def: FlowDef };

export const PRESETS: Preset[] = [
  {
    key: "subscription", finance: true, time: true, ar: "فاتورة اشتراك شهرية", en: "Monthly subscription invoice",
    descAr: "في يوم محدد من كل شهر: فاتورة لكل عميل يحمل وسماً، تُصدر وتُرسل له", descEn: "On a set day each month: an invoice for every customer with a tag, issued and sent",
    def: { trigger: { kind: "schedule", freq: "monthly", day: 1, time: "09:00", audience: { kind: "tag", tag: "" } }, match: "all", conditions: [], steps: [st("s1", "create_invoice", { lines: [{ itemId: "", description: "", qty: "1", price: "" }], days: "7" }), st("s2", "issue_doc"), st("s3", "send_doc", { text: "" })], options: opt({ allowFinance: true }) },
  },
  {
    key: "overdue", finance: true, ar: "تذكير بفاتورة متأخرة", en: "Overdue invoice reminder",
    descAr: "عند تأخر السداد: تذكير، ثم تذكير ثانٍ بعد 3 أيام، ثم مهمة للمسؤول. يتوقف تلقائياً عند السداد", descEn: "When payment is late: a reminder, a second after 3 days, then a task for the owner. Stops by itself once paid",
    def: { trigger: { kind: "event", event: "invoice.overdue" }, match: "all", conditions: [], steps: [st("s1", "send_text", { text: "" }), st("s2", "wait", { amount: "3", unit: "days" }), st("s3", "send_text", { text: "" }), st("s4", "wait", { amount: "3", unit: "days" }), st("s5", "create_task", { title: "", assignee: "owner", dueHours: "24" })], options: opt({ stopOn: ["invoice.paid", "credit_note.issued"] }) },
  },
  {
    key: "receipt", finance: true, ar: "إيصال بعد كل دفعة", en: "Receipt after every payment",
    descAr: "عند تسجيل أي دفعة يصل العميل رابط إيصالها", descEn: "Whenever a payment is recorded, the customer gets its receipt link",
    def: { trigger: { kind: "event", event: "payment.received" }, match: "all", conditions: [], steps: [st("s1", "send_receipt")], options: opt() },
  },
  {
    key: "quote", finance: true, ar: "متابعة عرض سعر", en: "Quote follow-up",
    descAr: "بعد يومين من إصدار العرض دون رد: رسالة، ثم تنبيه للمسؤول. يتوقف عند القبول أو الرفض", descEn: "Two days after a quote with no answer: a message, then an alert to the owner. Stops on accept or decline",
    def: { trigger: { kind: "event", event: "quote.sent" }, match: "all", conditions: [], steps: [st("s1", "wait", { amount: "2", unit: "days" }), st("s2", "send_text", { text: "" }), st("s3", "wait", { amount: "2", unit: "days" }), st("s4", "notify", { users: ["owner"], text: "" })], options: opt({ stopOn: ["quote.accepted", "quote.rejected", "quote.expired"] }) },
  },
  {
    key: "renewal", finance: false, time: true, ar: "تنبيه قبل انتهاء عقد", en: "Alert before a contract ends",
    descAr: "قبل 30 يوماً من تاريخ في بيانات العميل: مهمة لمسؤوله", descEn: "30 days before a date in the customer's data: a task for their owner",
    def: { trigger: { kind: "date", source: "contact_field", offsetDays: -30, time: "09:00", repeat: "none" }, match: "all", conditions: [], steps: [st("s1", "create_task", { title: "", assignee: "owner", dueHours: "48" })], options: opt() },
  },
];
