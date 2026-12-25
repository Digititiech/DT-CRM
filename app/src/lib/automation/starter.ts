import { eq } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import type { RuleAction, RuleCondition } from "@/db/schema";
import type { Trigger } from "./triggers";
import { saveForm } from "@/lib/forms/service";
import { defaultTypes } from "@/lib/work/defaults";
import type { FormFieldDef } from "@/db/schema";

/**
 * Starter pack: the client's GoHighLevel processes (spec §6) rebuilt as rules.
 * Everything is installed switched OFF, so an admin reads the texts and turns
 * each rule on. Installing twice adds nothing (matched by name).
 */
const TEMPLATES: { key: string; name: string; category: string; bodyAr: string; bodyEn: string }[] = [
  { key: "sales", name: "تأكيد استلام طلب", category: "المبيعات", bodyAr: "مرحباً {{contact.first_name}}، استلمنا طلبك رقم {{request.ref}} وسيتواصل معك أحد موظفينا قريباً. شكراً لاختيارك {{company.name}}.", bodyEn: "Hi {{contact.first_name}}, we received your request {{request.ref}}. One of our team will contact you soon. Thank you for choosing {{company.name}}." },
  { key: "owner", name: "تعريف بالموظف المسؤول", category: "المبيعات", bodyAr: "مرحباً {{contact.first_name}}، معك {{user.name}} من {{company.name}}، وسأكون المسؤول عن طلبك. يسعدني خدمتك.", bodyEn: "Hi {{contact.first_name}}, this is {{user.name}} from {{company.name}}. I will be looking after your request." },
  { key: "rating", name: "طلب تقييم الموظف", category: "التقييم", bodyAr: "شكراً لتعاملك مع {{company.name}}. نرجو تقييم خدمة موظفنا من هنا: {{form:rating}}", bodyEn: "Thank you for dealing with {{company.name}}. Please rate our employee's service here: {{form:rating}}" },
  { key: "google", name: "رابط مراجعة جوجل", category: "التقييم", bodyAr: "سعدنا بتقييمك! لو تكرّمت بمشاركة رأيك على جوجل: {{company.review_link}}", bodyEn: "We're glad you liked our service! Please share your review on Google: {{company.review_link}}" },
  { key: "complaint", name: "تأكيد استلام شكوى", category: "الشكاوى", bodyAr: "مرحباً {{contact.first_name}}، استلمنا شكواك رقم {{request.ref}} وسيتابعها المسؤول ويبلغك بالتطورات.", bodyEn: "Hi {{contact.first_name}}, we received your complaint {{request.ref}}. The person in charge will follow up and keep you updated." },
  { key: "c_pending", name: "الشكوى قيد المعالجة", category: "الشكاوى", bodyAr: "شكواك رقم {{request.ref}} قيد المعالجة الآن، وسنبلغك فور حلها.", bodyEn: "Your complaint {{request.ref}} is being handled. We will let you know once it is solved." },
  { key: "c_solved", name: "تم حل الشكوى", category: "الشكاوى", bodyAr: "تم حل شكواك رقم {{request.ref}}. نشكر صبرك، ولا تتردد بالتواصل معنا لأي ملاحظة.", bodyEn: "Your complaint {{request.ref}} has been solved. Thank you for your patience." },
  { key: "c_unsolved", name: "تعذر حل الشكوى", category: "الشكاوى", bodyAr: "نعتذر، لم نتمكن من حل شكواك رقم {{request.ref}} بالكامل. سيتواصل معك المدير المسؤول.", bodyEn: "We're sorry, we could not fully solve your complaint {{request.ref}}. A manager will contact you." },
];

type Starter = { name: string; trigger: Trigger; filter?: Record<string, string>; match?: "all" | "any"; when?: RuleCondition[]; then: RuleAction[]; otherwise?: RuleAction[] };

function rules(t: Record<string, string>): Starter[] {
  const tagSwap = (to: string, add: string | null): Starter => ({
    name: `وسوم حالة الطلب: ${({ won: "تم البيع", lost: "خسارة", abandoned: "متروك", open: "إعادة فتح" } as Record<string, string>)[to]}`,
    trigger: "item.status_changed",
    filter: { to },
    when: [{ field: "item.type", op: "eq", value: "sales_request" }],
    then: [
      ...["won deal", "lost deal", "abandoned order"].filter((x) => x !== add).map((tag): RuleAction => ({ type: "remove_tag", tag })),
      ...(add ? [{ type: "add_tag", tag: add } as RuleAction] : []),
    ],
  });
  const complaintStage = (stage: string, template: string, extra: RuleAction[] = []): Starter => ({
    name: `شكوى: رسالة عند ${stage === "pending" ? "التعليق" : stage === "solved" ? "الحل" : "عدم الحل"}`,
    trigger: "item.stage_changed",
    filter: { to: stage },
    when: [{ field: "item.type", op: "eq", value: "complaint" }],
    then: [{ type: "send_template", templateId: template }, { type: "notify", users: ["managers"], text: `تحديث الشكوى {{request.ref}} لـ {{contact.name}}: ${stage}` }, ...extra],
  });
  return [
    { name: "عميل جديد: تعيين المسؤول الافتراضي", trigger: "contact.created", when: [{ field: "contact.owner", op: "unset" }], then: [{ type: "assign_owner", userId: "default" }] },
    {
      name: "طلب مبيعات جديد: تأكيد وتنبيه المدير",
      trigger: "item.created",
      filter: { typeKey: "sales_request" },
      then: [{ type: "add_tag", tag: "new order" }, { type: "send_template", templateId: t.sales }, { type: "notify", users: ["managers"], text: "طلب مبيعات جديد {{request.ref}} من {{contact.name}}" }],
    },
    { name: "طلب VIP جديد", trigger: "item.created", filter: { typeKey: "vip_request" }, then: [{ type: "add_tag", tag: "vip" }, { type: "send_template", templateId: t.sales }, { type: "notify", users: ["managers"], text: "طلب VIP جديد {{request.ref}} من {{contact.name}}" }] },
    { name: "تعيين المسؤول: رسالة للعميل وتنبيه الموظف", trigger: "contact.owner_assigned", when: [{ field: "contact.owner", op: "set" }], then: [{ type: "send_template", templateId: t.owner }, { type: "notify", users: ["owner"], text: "أصبحت مسؤولاً عن العميل {{contact.name}}" }] },
    tagSwap("won", "won deal"),
    tagSwap("lost", "lost deal"),
    tagSwap("abandoned", "abandoned order"),
    tagSwap("open", null),
    {
      name: "بعد إغلاق الطلب: طلب تقييم الموظف",
      trigger: "item.status_changed",
      match: "any",
      when: [{ field: "event.to", op: "eq", value: "won" }, { field: "event.to", op: "eq", value: "lost" }],
      then: [{ type: "wait", minutes: 60 }, { type: "send_template", templateId: t.rating }],
    },
    {
      name: "نتيجة التقييم: جوجل إن كان جيداً، وإلا تنبيه المدراء",
      trigger: "form.submitted",
      filter: { formSlug: "rating" },
      when: [{ field: "form.score", op: "gte", value: "setting:goodRating" }],
      then: [{ type: "move_stage", stage: "good" }, { type: "add_tag", tag: "good rating" }, { type: "wait", minutes: 120 }, { type: "send_template", templateId: t.google }],
      otherwise: [{ type: "move_stage", stage: "bad" }, { type: "add_tag", tag: "bad rating" }, { type: "notify", users: ["rating_alert"], text: "تقييم منخفض من {{contact.name}} ({{contact.phone}})" }],
    },
    { name: "شكوى جديدة: تأكيد للعميل وتنبيه المدراء", trigger: "item.created", filter: { typeKey: "complaint" }, then: [{ type: "add_tag", tag: "complaint" }, { type: "send_template", templateId: t.complaint }, { type: "notify", users: ["managers"], text: "شكوى جديدة {{request.ref}} من {{contact.name}}" }] },
    { name: "طلب مراجعة: تنبيه المدراء", trigger: "form.submitted", filter: { formSlug: "review-request" }, then: [{ type: "notify", users: ["managers"], text: "طلب مراجعة من {{contact.name}} ({{contact.phone}})" }] },
    { name: "رفع مستندات: تنبيه المسؤول", trigger: "form.submitted", filter: { formSlug: "file-upload" }, then: [{ type: "notify", users: ["owner"], text: "رفع {{contact.name}} مستندات جديدة" }, { type: "create_task", title: "مراجعة مستندات {{contact.name}}", assignee: "owner", dueHours: 24 }] },
    complaintStage("pending", t.c_pending),
    complaintStage("solved", t.c_solved, [{ type: "add_tag", tag: "complaint solved" }]),
    complaintStage("unsolved", t.c_unsolved),
  ];
}

/** Installs the missing templates, the rating form and the rules (all off). Returns how many rules were added. */
export async function installStarterPack(actor: Actor) {
  if (actor.kind !== "user" || actor.role !== "admin") throw new Error("not allowed");
  const added = await withActor(actor, async (tx) => {
    const ids: Record<string, string> = {};
    for (const tp of TEMPLATES) {
      await tx.insert(s.messageTemplate).values({ name: tp.name, category: tp.category, bodyAr: tp.bodyAr, bodyEn: tp.bodyEn, createdByUserId: actor.userId }).onConflictDoNothing();
      const [r] = await tx.select({ id: s.messageTemplate.id }).from(s.messageTemplate).where(eq(s.messageTemplate.name, tp.name));
      ids[tp.key] = r.id;
    }
    const have = new Set((await tx.select({ name: s.automationRule.name }).from(s.automationRule)).map((r) => r.name));
    const list = rules(ids).filter((r) => !have.has(r.name));
    let pos = 100;
    for (const r of list)
      await tx.insert(s.automationRule).values({ name: r.name, trigger: r.trigger, triggerFilter: r.filter ?? {}, match: r.match ?? "all", conditions: r.when ?? [], actions: r.then, elseActions: r.otherwise ?? [], active: false, position: pos++ });
    return list.length;
  });
  const have = new Set((await withActor(actor, (tx) => tx.select({ slug: s.form.slug }).from(s.form))).map((f) => f.slug));
  for (const f of starterForms()) if (!have.has(f.slug)) await saveForm(actor, null, f);
  return added;
}

/* ---------------- the office's GoHighLevel forms ---------------- */

/** A request field's options, so form answers land on valid values. */
const optionsOf = (typeKey: string, fieldKey: string) => defaultTypes.find((t) => t.key === typeKey)?.fields.find((f) => f.key === fieldKey)?.options ?? [];
const nameQ: FormFieldDef = { key: "name", labelAr: "الاسم", labelEn: "Name", type: "text", required: true, mapsTo: "contact.name" };
const phoneQ: FormFieldDef = { key: "phone", labelAr: "رقم الهاتف (واتساب)", labelEn: "Phone (WhatsApp)", type: "phone", required: true, mapsTo: "contact.phone" };
const emailQ: FormFieldDef = { key: "email", labelAr: "البريد الإلكتروني", labelEn: "Email", type: "email", mapsTo: "contact.email" };
const sel = (typeKey: string, key: string, labelAr: string, labelEn: string, required = false): FormFieldDef => ({ key, labelAr, labelEn, type: "select", required, options: optionsOf(typeKey, key), mapsTo: `item.${key}` });

/**
 * The forms the office used in GoHighLevel (CC-Sales Request, VIP, general
 * queries, Complaint, Review request, File upload), rebuilt with the same
 * questions; answers go to the request's fields. The GHL "CC-Agent" question
 * named staff in the form: here the request's assignee does that job.
 */
function starterForms() {
  return [
    {
      name: "طلب مبيعات (مركز الاتصال)",
      slug: "sales-request",
      titleAr: "طلب عاملة منزلية",
      titleEn: "Domestic worker request",
      introAr: "املأ بياناتك وسيتواصل معك موظف المبيعات.",
      createTypeKey: "sales_request",
      tag: "new order",
      fields: [
        nameQ,
        phoneQ,
        emailQ,
        sel("sales_request", "profession", "المهنة المطلوبة", "Profession needed", true),
        sel("sales_request", "interest_level", "درجة الاهتمام", "Interest level"),
        sel("sales_request", "lead_source", "مصدر الطلب", "Lead source"),
        sel("sales_request", "contacting_type", "نوع التواصل", "Contacting type"),
        { key: "notes", labelAr: "ملاحظات الطلب", labelEn: "Request notes", type: "longtext", mapsTo: "item.notes" } as FormFieldDef,
      ],
    },
    {
      name: "طلب VIP",
      slug: "vip-request",
      titleAr: "طلب خدمة VIP",
      titleEn: "VIP service request",
      createTypeKey: "vip_request",
      tag: "vip",
      fields: [nameQ, phoneQ, emailQ, sel("vip_request", "profession", "المهنة المطلوبة", "Profession needed"), { key: "notes", labelAr: "ملاحظات", labelEn: "Notes", type: "longtext", mapsTo: "item.notes" } as FormFieldDef],
    },
    {
      name: "استفسار عام",
      slug: "general-queries",
      titleAr: "استفسار عام",
      titleEn: "General query",
      createTypeKey: "general_inquiry",
      fields: [
        nameQ,
        phoneQ,
        { key: "source", labelAr: "مصدر الطلب", labelEn: "Lead source", type: "select", options: optionsOf("sales_request", "lead_source"), mapsTo: "none" } as FormFieldDef,
        { key: "notes", labelAr: "استفسارك", labelEn: "Your question", type: "longtext", required: true, mapsTo: "item.notes" } as FormFieldDef,
      ],
    },
    {
      name: "نموذج شكوى",
      slug: "complaint",
      titleAr: "تقديم شكوى",
      titleEn: "Submit a complaint",
      introAr: "نأسف لما حدث. اكتب التفاصيل وسيتابعها المسؤول ويبلغك بالتطورات.",
      createTypeKey: "complaint",
      tag: "complaint",
      fields: [
        nameQ,
        phoneQ,
        emailQ,
        sel("complaint", "complaint_type", "نوع الشكوى", "Complaint type", true),
        { key: "complaint_notes", labelAr: "تفاصيل الشكوى", labelEn: "Complaint details", type: "longtext", required: true, mapsTo: "item.complaint_notes" } as FormFieldDef,
      ],
    },
    {
      name: "طلب مراجعة",
      slug: "review-request",
      titleAr: "شاركنا رأيك",
      titleEn: "Share your feedback",
      tag: "review request",
      fields: [nameQ, phoneQ, { key: "feedback", labelAr: "رأيك في الخدمة", labelEn: "Your feedback", type: "longtext", mapsTo: "none" } as FormFieldDef],
    },
    {
      name: "رفع الملفات",
      slug: "file-upload",
      titleAr: "رفع المستندات",
      titleEn: "Upload documents",
      introAr: "ارفع صور المستندات المطلوبة (جواز، هوية، إيصال تحويل…).",
      tag: "documents",
      fields: [nameQ, phoneQ, { key: "documents", labelAr: "المستندات", labelEn: "Documents", type: "file", required: true, mapsTo: "contact.custom.customer_documents" } as FormFieldDef],
    },
    {
      name: "تقييم الموظف",
      slug: "rating",
      titleAr: "قيّم خدمة موظفنا",
      titleEn: "Rate our service",
      createTypeKey: "rating",
      fields: [
        nameQ,
        phoneQ,
        { key: "score", labelAr: "كم تقيّم الخدمة؟", labelEn: "How would you rate the service?", type: "rating", required: true, mapsTo: "item.score" } as FormFieldDef,
        { key: "comment", labelAr: "ملاحظاتك", labelEn: "Your comments", type: "longtext", mapsTo: "item.comment" } as FormFieldDef,
      ],
    },
  ];
}
