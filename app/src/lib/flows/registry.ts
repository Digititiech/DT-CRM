/**
 * THE registry (owner, 2026-12-28): every event, action and variable of the program is described
 * here once, in Arabic and English. The engine, the builder screen, the public API
 * (GET /automation-registry), the webhook event list and the help text all read it.
 *
 * RULE: a new feature adds its events, actions and variables here. tests/flows.test.ts refuses an
 * entry without a description, an executor or (for actions) its API counterpart.
 *
 * Client-safe: no imports.
 */
type T = { ar: string; en: string };
export type Ref = "contact" | "card" | "doc" | "payment" | "conversation";
export type Group = "contacts" | "messages" | "cards" | "tasks" | "forms" | "finance" | "team" | "control";
export const GROUPS: Record<Group, T> = {
  contacts: { ar: "العملاء", en: "Customers" },
  messages: { ar: "الرسائل", en: "Messages" },
  cards: { ar: "البطاقات", en: "Cards" },
  tasks: { ar: "المهام", en: "Tasks" },
  forms: { ar: "النماذج", en: "Forms" },
  finance: { ar: "المالية", en: "Finance" },
  team: { ar: "التنبيهات", en: "Alerts" },
  control: { ar: "التحكم في المسار", en: "Flow control" },
};

/* ------------------------------------------------------------------ events */
export type FilterKind = "form" | "type" | "stage" | "status" | "person" | "number";
export type EventDef = T & { group: Group; desc: T; refs: Ref[]; filters?: { key: string; kind: FilterKind }[]; feature: string };
const docEvent = (ar: string, en: string, dAr: string, dEn: string): EventDef => ({ ar, en, group: "finance", desc: { ar: dAr, en: dEn }, refs: ["contact", "card", "doc"], feature: "finance" });

export const EVENTS = {
  "contact.created": { ar: "عميل جديد", en: "New customer", group: "contacts", desc: { ar: "عند إضافة عميل من أي مصدر: رسالة أو نموذج أو موظف أو API", en: "When a customer is added from any source: a message, a form, an employee or the API" }, refs: ["contact"], feature: "contacts" },
  "contact.owner_assigned": { ar: "تعيين مسؤول للعميل", en: "Customer gets an owner", group: "contacts", desc: { ar: "عند تعيين موظف مسؤولاً عن العميل أو تغييره", en: "When an employee becomes responsible for a customer, or that changes" }, refs: ["contact"], filters: [{ key: "to", kind: "person" }], feature: "contacts" },
  "message.received": { ar: "وصول رسالة", en: "Message received", group: "messages", desc: { ar: "عند وصول رسالة واتساب من عميل", en: "When a WhatsApp message arrives from a customer" }, refs: ["contact", "conversation"], filters: [{ key: "numberId", kind: "number" }], feature: "inbox" },
  "conversation.started": { ar: "بدء محادثة", en: "Chat started", group: "messages", desc: { ar: "عندما يفتح موظف محادثة جديدة مع عميل على رقم، قبل أي رسالة", en: "When an employee opens a new chat with a customer on a number, before any message" }, refs: ["contact", "conversation"], filters: [{ key: "numberId", kind: "number" }], feature: "inbox" },
  "form.submitted": { ar: "إرسال نموذج", en: "Form submitted", group: "forms", desc: { ar: "عند إرسال أي نموذج أو نموذج محدد", en: "When any form, or one chosen form, is submitted" }, refs: ["contact"], filters: [{ key: "formId", kind: "form" }], feature: "forms" },
  "item.created": { ar: "بطاقة جديدة", en: "New card", group: "cards", desc: { ar: "عند إنشاء بطاقة في سير عمل", en: "When a card is created in a workflow" }, refs: ["contact", "card"], filters: [{ key: "typeKey", kind: "type" }], feature: "work" },
  "item.stage_changed": { ar: "تغيّر مرحلة بطاقة", en: "Card changes stage", group: "cards", desc: { ar: "عند انتقال بطاقة إلى مرحلة أخرى", en: "When a card moves to another stage" }, refs: ["contact", "card"], filters: [{ key: "typeKey", kind: "type" }, { key: "to", kind: "stage" }], feature: "work" },
  "item.status_changed": { ar: "إغلاق بطاقة أو إعادة فتحها", en: "Card closed or reopened", group: "cards", desc: { ar: "عند تغيّر حالة البطاقة: ناجحة أو خاسرة أو متعثّرة أو مفتوحة", en: "When a card's status changes: won, lost, abandoned or open" }, refs: ["contact", "card"], filters: [{ key: "typeKey", kind: "type" }, { key: "to", kind: "status" }], feature: "work" },
  "item.assigned": { ar: "إسناد بطاقة", en: "Card assigned", group: "cards", desc: { ar: "عند إسناد بطاقة لموظف أو تغيير المسؤول عنها", en: "When a card is assigned or its assignee changes" }, refs: ["contact", "card"], filters: [{ key: "typeKey", kind: "type" }, { key: "to", kind: "person" }], feature: "work" },
  "quote.sent": docEvent("إصدار عرض سعر", "Quote issued", "عند إصدار عرض سعر برقم نهائي", "When a quote is issued with its final number"),
  "quote.accepted": docEvent("قبول عرض سعر", "Quote accepted", "عند قبول العميل العرض من الرابط أو تسجيل قبوله", "When the customer accepts from the link, or staff record it"),
  "quote.rejected": docEvent("رفض عرض سعر", "Quote declined", "عند رفض العميل العرض أو تسجيل رفضه", "When the customer declines, or staff record it"),
  "quote.expired": docEvent("انتهاء عرض سعر", "Quote expired", "عند مرور تاريخ صلاحية العرض دون رد", "When a quote passes its validity date unanswered"),
  "invoice.issued": docEvent("إصدار فاتورة", "Invoice issued", "عند إصدار فاتورة برقم نهائي", "When an invoice is issued with its final number"),
  "invoice.overdue": docEvent("تأخر سداد فاتورة", "Invoice overdue", "مرة واحدة، في أول يوم بعد تاريخ الاستحقاق دون سداد كامل", "Once, on the first day after the due date without full payment"),
  "invoice.partially_paid": docEvent("سداد جزئي", "Partial payment", "عند تسجيل دفعة لا تغطي كامل الفاتورة", "When a payment does not cover the whole invoice"),
  "invoice.paid": docEvent("سداد فاتورة بالكامل", "Invoice paid", "عند سداد كامل قيمة الفاتورة", "When an invoice is paid in full"),
  "payment.received": { ...docEvent("تسجيل دفعة", "Payment recorded", "عند تسجيل أي دفعة، كاملة أو جزئية", "When any payment is recorded, full or partial"), refs: ["contact", "card", "doc", "payment"] },
  "credit_note.issued": docEvent("إصدار إشعار دائن", "Credit note issued", "عند إلغاء فاتورة بإشعار دائن", "When an invoice is cancelled with a credit note"),
  "discount.requested": docEvent("طلب موافقة على خصم", "Discount approval asked", "عندما يطلب موظف موافقة المدير على خصم أعلى من سقفه", "When an employee asks a manager to approve a discount above their cap"),
  "discount.decided": docEvent("الرد على طلب خصم", "Discount request answered", "عند موافقة المدير على الخصم أو رفضه", "When a manager approves or refuses the discount"),
  "delivery.confirmed": docEvent("تأكيد استلام", "Delivery confirmed", "عند تأكيد العميل استلام التسليم", "When the customer confirms a delivery"),
  "expense.created": { ar: "تسجيل مصروف", en: "Expense recorded", group: "finance", desc: { ar: "عند تسجيل مصروف جديد", en: "When a new expense is recorded" }, refs: [], feature: "finance" },
} as const satisfies Record<string, EventDef>;
export type EventKey = keyof typeof EVENTS;
export const EVENT_KEYS = Object.keys(EVENTS) as EventKey[];
export const eventDef = (k: string): EventDef | undefined => (EVENTS as Record<string, EventDef>)[k];

/* ------------------------------------------------------------------ dates a flow can start around */
export const DATE_SOURCES = {
  contact_field: { ar: "تاريخ في بيانات العميل", en: "A date field of the customer", refs: ["contact"] },
  card_field: { ar: "تاريخ في بطاقة مفتوحة", en: "A date field of an open card", refs: ["contact", "card"] },
  invoice_due: { ar: "استحقاق فاتورة غير مسددة", en: "Due date of an unpaid invoice", refs: ["contact", "card", "doc"] },
  quote_valid: { ar: "انتهاء صلاحية عرض سعر لم يُرد عليه", en: "Last valid day of an unanswered quote", refs: ["contact", "card", "doc"] },
} as const satisfies Record<string, T & { refs: Ref[] }>;
export type DateSource = keyof typeof DATE_SOURCES;

/* ------------------------------------------------------------------ actions */
export type InputKind =
  | "text" | "line" | "number" | "template" | "tag" | "person" | "people" | "type" | "stage" | "choice"
  | "sender" | "lines" | "expense_account" | "money_account" | "minutes";
export type InputDef = T & { key: string; kind: InputKind; required?: boolean; options?: ({ value: string } & T)[]; default?: unknown; help?: T };
export type ActionDef = T & {
  group: Group;
  desc: T;
  /** What the flow must have by this step. */
  needs?: Ref;
  /** What the step adds for the next ones. */
  gives?: Ref;
  /** Posts to the books: only in a flow whose manager allowed it. */
  money?: boolean;
  inputs: InputDef[];
  outputs?: (T & { key: string })[];
  feature?: string;
  /** The same thing in the public API; null for flow control only. */
  api: string | null;
};
const UNITS = [{ value: "minutes", ar: "دقائق", en: "minutes" }, { value: "hours", ar: "ساعات", en: "hours" }, { value: "days", ar: "أيام", en: "days" }];
const METHOD_OPTIONS = [
  { value: "bank_transfer", ar: "تحويل بنكي", en: "Bank transfer" }, { value: "cash", ar: "نقداً", en: "Cash" }, { value: "card", ar: "بطاقة", en: "Card" },
  { value: "cheque", ar: "شيك", en: "Cheque" }, { value: "online", ar: "دفع إلكتروني", en: "Online" }, { value: "other", ar: "أخرى", en: "Other" },
];
/** "chat", "owner" or the id of one of our numbers. */
const FROM: InputDef = { key: "from", kind: "sender", ar: "الإرسال من", en: "Send from", help: { ar: "رقم المحادثة الحالية، أو رقم الموظف المسؤول عن العميل والبطاقة وقت الإرسال، أو رقم تختاره", en: "The current chat's number, the number of whoever is responsible for the customer and card at that moment, or one you choose" } };
const LINES: InputDef = { key: "lines", kind: "lines", required: true, ar: "البنود", en: "Lines" };
const NOTES: InputDef = { key: "notes", kind: "text", ar: "ملاحظات على المستند", en: "Notes on the document" };
const DOC_OUT = [{ key: "number", ar: "رقم المستند", en: "Document number" }, { key: "total", ar: "الإجمالي", en: "Total" }, { key: "link", ar: "رابط المستند", en: "Document link" }];

export const ACTIONS = {
  send_text: { ar: "إرسال رسالة", en: "Send a message", group: "messages", desc: { ar: "رسالة واتساب للعميل، ضمن الإرسال البطيء وساعات العمل، وتُتجاهل لمن فعّل عدم الإزعاج", en: "A WhatsApp message to the customer, in the slow queue and working hours; skipped for do-not-disturb" }, needs: "contact", inputs: [{ key: "text", kind: "text", required: true, ar: "نص الرسالة", en: "Message text" }, FROM], feature: "inbox", api: "POST /messages" },
  send_template: { ar: "إرسال قالب", en: "Send a template", group: "messages", desc: { ar: "قالب من قوالب الشركة بمرفقه ولغة العميل", en: "One of the company's templates, with its attachment and in the customer's language" }, needs: "contact", inputs: [{ key: "templateId", kind: "template", required: true, ar: "القالب", en: "Template" }, FROM], feature: "templates", api: "POST /messages" },
  add_tag: { ar: "إضافة وسم", en: "Add a tag", group: "contacts", desc: { ar: "يضيف وسماً للعميل، وينشئه إن لم يوجد", en: "Tags the customer, creating the tag if needed" }, needs: "contact", inputs: [{ key: "tag", kind: "tag", required: true, ar: "الوسم", en: "Tag" }], api: "POST /contacts/{id}/tags" },
  remove_tag: { ar: "إزالة وسم", en: "Remove a tag", group: "contacts", desc: { ar: "يزيل وسماً من العميل", en: "Removes a tag from the customer" }, needs: "contact", inputs: [{ key: "tag", kind: "tag", required: true, ar: "الوسم", en: "Tag" }], api: "DELETE /contacts/{id}/tags" },
  assign_owner: { ar: "تعيين المسؤول", en: "Set the owner", group: "contacts", desc: { ar: "يعيّن موظفاً مسؤولاً عن العميل، وتنتقل معه بطاقاته المفتوحة", en: "Makes an employee responsible for the customer; open cards move with them" }, needs: "contact", inputs: [{ key: "userId", kind: "person", required: true, ar: "الموظف", en: "Employee", default: "default" }], api: "PATCH /contacts/{id}" },
  create_item: { ar: "إنشاء بطاقة", en: "Create a card", group: "cards", desc: { ar: "بطاقة جديدة للعميل في أول مرحلة، وتصبح بطاقة الخطوات التالية", en: "A new card for the customer in the first stage; the next steps work on it" }, needs: "contact", gives: "card", inputs: [{ key: "typeKey", kind: "type", required: true, ar: "سير العمل", en: "Workflow" }, { key: "title", kind: "line", ar: "العنوان", en: "Title" }], outputs: [{ key: "ref", ar: "رقم البطاقة", en: "Card number" }], feature: "work", api: "POST /cards" },
  move_stage: { ar: "نقل البطاقة إلى مرحلة", en: "Move the card", group: "cards", desc: { ar: "ينقل البطاقة الحالية إلى مرحلة أخرى", en: "Moves the current card to another stage" }, needs: "card", inputs: [{ key: "stage", kind: "stage", required: true, ar: "المرحلة", en: "Stage" }], feature: "work", api: "PATCH /cards/{ref}" },
  add_note: { ar: "ملاحظة على البطاقة", en: "Card note", group: "cards", desc: { ar: "ملاحظة داخلية لا يراها العميل", en: "An internal note the customer never sees" }, needs: "card", inputs: [{ key: "text", kind: "text", required: true, ar: "الملاحظة", en: "Note" }], feature: "notes", api: "POST /cards/{ref}/notes" },
  create_task: { ar: "إنشاء مهمة", en: "Create a task", group: "tasks", desc: { ar: "مهمة لموظف مع موعد، ويصله تنبيه", en: "A task for an employee with a due time; they are alerted" }, inputs: [{ key: "title", kind: "line", required: true, ar: "عنوان المهمة", en: "Task title" }, { key: "assignee", kind: "person", required: true, ar: "الموظف", en: "Employee", default: "owner" }, { key: "dueHours", kind: "number", ar: "خلال (ساعات)", en: "Due in (hours)", default: 24 }], feature: "tasks", api: "POST /tasks" },
  notify: { ar: "تنبيه الفريق", en: "Alert the team", group: "team", desc: { ar: "تنبيه داخل النظام وعلى هواتف من فعّلوا الإشعارات", en: "An alert in the app, and on phones with notifications on" }, inputs: [{ key: "users", kind: "people", required: true, ar: "من ينبَّه", en: "Who to alert", default: ["managers"] }, { key: "text", kind: "text", required: true, ar: "نص التنبيه", en: "Alert text" }], api: null },

  create_quote: { ar: "إنشاء عرض سعر", en: "Create a quote", group: "finance", desc: { ar: "مسودة عرض سعر للعميل، وتصبح مستند الخطوات التالية", en: "A draft quote for the customer; the next steps work on it" }, needs: "contact", gives: "doc", inputs: [LINES, { key: "days", kind: "number", ar: "صالح لمدة (أيام)", en: "Valid for (days)", help: { ar: "فارغ: حسب إعدادات المالية", en: "Empty: as in finance settings" } }, NOTES], outputs: DOC_OUT, feature: "finance", api: "POST /finance/documents" },
  create_invoice: { ar: "إنشاء فاتورة", en: "Create an invoice", group: "finance", desc: { ar: "مسودة فاتورة للعميل، وتصبح مستند الخطوات التالية", en: "A draft invoice for the customer; the next steps work on it" }, needs: "contact", gives: "doc", inputs: [LINES, { key: "days", kind: "number", ar: "تستحق خلال (أيام)", en: "Due in (days)", help: { ar: "فارغ: حسب إعدادات المالية", en: "Empty: as in finance settings" } }, NOTES], outputs: DOC_OUT, feature: "finance", api: "POST /finance/documents" },
  quote_to_invoice: { ar: "تحويل العرض إلى فاتورة", en: "Turn the quote into an invoice", group: "finance", desc: { ar: "مسودة فاتورة بنفس بنود العرض، ويُعلَّم العرض مقبولاً", en: "A draft invoice with the quote's lines; the quote is marked accepted" }, needs: "doc", gives: "doc", inputs: [], outputs: DOC_OUT, feature: "finance", api: "POST /finance/documents/{id}/invoice" },
  issue_doc: { ar: "إصدار المستند", en: "Issue the document", group: "finance", desc: { ar: "يعطي المسودة رقمها النهائي ويسجلها في الدفاتر. لا يمكن تعديلها بعد ذلك", en: "Gives the draft its final number and books it. It can't be edited afterwards" }, needs: "doc", money: true, inputs: [], outputs: DOC_OUT, feature: "finance", api: "POST /finance/documents/{id}/issue" },
  send_doc: { ar: "إرسال المستند للعميل", en: "Send the document", group: "finance", desc: { ar: "رابط المستند على واتساب مع نص الشركة", en: "The document's link on WhatsApp with the company's own text" }, needs: "doc", inputs: [{ key: "text", kind: "text", ar: "النص قبل الرابط", en: "Text before the link", help: { ar: "فارغ: النص من إعدادات المالية، أو الرابط وحده", en: "Empty: the finance settings' text, or the link alone" } }], feature: "finance", api: "POST /finance/documents/{id}/send" },
  record_payment: { ar: "تسجيل دفعة", en: "Record a payment", group: "finance", desc: { ar: "يسجل دفعة على الفاتورة ويصدر رقم إيصال", en: "Records a payment on the invoice and gives it a receipt number" }, needs: "doc", gives: "payment", money: true, inputs: [{ key: "amount", kind: "line", ar: "المبلغ", en: "Amount", help: { ar: "فارغ: كل المتبقي", en: "Empty: all that is left" } }, { key: "method", kind: "choice", required: true, ar: "الطريقة", en: "Method", options: METHOD_OPTIONS, default: "bank_transfer" }, { key: "reference", kind: "line", ar: "المرجع", en: "Reference" }], outputs: [{ key: "amount", ar: "المبلغ", en: "Amount" }, { key: "number", ar: "رقم الإيصال", en: "Receipt number" }], feature: "finance", api: "POST /finance/documents/{id}/payments" },
  send_receipt: { ar: "إرسال الإيصال للعميل", en: "Send the receipt", group: "finance", desc: { ar: "رابط إيصال آخر دفعة على واتساب", en: "The latest payment's receipt link on WhatsApp" }, needs: "payment", inputs: [], feature: "finance", api: "POST /finance/payments/{id}/send" },
  create_delivery: { ar: "سند تسليم", en: "Delivery note", group: "finance", desc: { ar: "سند تسليم بكل ما لم يُسلَّم من الفاتورة، ويصبح مستند الخطوات التالية", en: "A delivery note for everything not yet delivered; the next steps work on it" }, needs: "doc", gives: "doc", money: true, inputs: [NOTES], outputs: [{ key: "number", ar: "رقم السند", en: "Note number" }, { key: "link", ar: "رابط السند", en: "Note link" }], feature: "finance", api: "POST /finance/documents/{id}/delivery" },
  add_expense: { ar: "تسجيل مصروف", en: "Record an expense", group: "finance", desc: { ar: "يسجل مصروفاً في الدفاتر، مثل إيجار شهري", en: "Books an expense, such as monthly rent" }, money: true, inputs: [{ key: "accountId", kind: "expense_account", required: true, ar: "نوع المصروف", en: "Category" }, { key: "paidFromAccountId", kind: "money_account", required: true, ar: "دُفع من", en: "Paid from" }, { key: "net", kind: "line", required: true, ar: "المبلغ قبل الضريبة", en: "Amount before VAT" }, { key: "tax", kind: "line", ar: "الضريبة", en: "VAT" }, { key: "supplier", kind: "line", ar: "المورد", en: "Supplier" }, NOTES], outputs: [{ key: "total", ar: "الإجمالي", en: "Total" }], feature: "finance", api: "POST /finance/expenses" },

  if: { ar: "إذا تحقق شرط", en: "If", group: "control", desc: { ar: "يكمل في فرع «نعم» أو فرع «لا» حسب بيانات هذه اللحظة", en: "Goes down the Yes or the No branch by the data at that moment" }, inputs: [], api: null },
  wait: { ar: "انتظار مدة", en: "Wait", group: "control", desc: { ar: "يتوقف ثم يكمل من مكانه، حتى بعد إعادة تشغيل الخادم", en: "Pauses, then continues from the same place, even after a restart" }, inputs: [{ key: "amount", kind: "number", required: true, ar: "المدة", en: "How long", default: 1 }, { key: "unit", kind: "choice", required: true, ar: "الوحدة", en: "Unit", options: UNITS, default: "days" }], api: null },
  wait_until: { ar: "انتظار حتى تاريخ", en: "Wait until a date", group: "control", desc: { ar: "ينتظر حتى تاريخ أو قبله أو بعده بأيام، ويكمل فوراً إن كان قد مضى", en: "Waits until a date, or days before or after it; continues at once if it has passed" }, inputs: [{ key: "date", kind: "line", required: true, ar: "التاريخ", en: "Date", default: "{{doc.due_date}}" }, { key: "offsetDays", kind: "number", ar: "أيام بعده (سالب: قبله)", en: "Days after (negative: before)", default: 0 }, { key: "time", kind: "line", ar: "الساعة", en: "Time", default: "09:00" }], api: null },
  stop: { ar: "إنهاء المسار", en: "Stop the flow", group: "control", desc: { ar: "ينهي هذا التشغيل هنا", en: "Ends this run here" }, inputs: [], api: null },
} as const satisfies Record<string, ActionDef>;
export type ActionType = keyof typeof ACTIONS;
export const ACTION_TYPES = Object.keys(ACTIONS) as ActionType[];
/** The package part a step belongs to, if any (see "partOf" in lib/permissions/features.ts). */
export const partOf = (type: string): "flows_finance" | "flows_branches" | null => (type === "if" ? "flows_branches" : actionDef(type)?.group === "finance" ? "flows_finance" : null);
export const actionDef = (k: string): ActionDef | undefined => (ACTIONS as Record<string, ActionDef>)[k];

/* ------------------------------------------------------------------ variables */
export type VarDef = T & { key: string; ref?: Ref; kind: "text" | "number" | "date" | "bool" | "person" | "stage" | "type" | "status" };
/** Values a condition can read and a text can show as {{key}}. Custom fields are added per company. */
export const VARS: VarDef[] = [
  { key: "contact.name", ref: "contact", kind: "text", ar: "اسم العميل", en: "Customer name" },
  { key: "contact.first_name", ref: "contact", kind: "text", ar: "الاسم الأول", en: "First name" },
  { key: "contact.phone", ref: "contact", kind: "text", ar: "رقم العميل", en: "Customer phone" },
  { key: "contact.email", ref: "contact", kind: "text", ar: "بريد العميل", en: "Customer email" },
  { key: "contact.source", ref: "contact", kind: "text", ar: "مصدر العميل", en: "Customer source" },
  { key: "contact.owner", ref: "contact", kind: "person", ar: "مسؤول العميل", en: "Customer owner" },
  { key: "contact.dnd", ref: "contact", kind: "bool", ar: "عدم الإزعاج", en: "Do not disturb" },
  { key: "user.name", ref: "contact", kind: "text", ar: "اسم الموظف المسؤول", en: "Owner's name" },
  { key: "card.ref", ref: "card", kind: "number", ar: "رقم البطاقة", en: "Card number" },
  { key: "card.title", ref: "card", kind: "text", ar: "عنوان البطاقة", en: "Card title" },
  { key: "card.type", ref: "card", kind: "type", ar: "سير العمل", en: "Workflow" },
  { key: "card.stage", ref: "card", kind: "stage", ar: "مرحلة البطاقة", en: "Card stage" },
  { key: "card.status", ref: "card", kind: "status", ar: "حالة البطاقة", en: "Card status" },
  { key: "card.assignee", ref: "card", kind: "person", ar: "مسؤول البطاقة", en: "Card assignee" },
  { key: "card.source", ref: "card", kind: "text", ar: "مصدر البطاقة", en: "Card source" },
  { key: "card.created_by", ref: "card", kind: "text", ar: "منشئ البطاقة (موظف)", en: "Card created by (employee)" },
  { key: "message.text", ref: "conversation", kind: "text", ar: "نص الرسالة", en: "Message text" },
  { key: "message.first", ref: "conversation", kind: "bool", ar: "أول رسالة من العميل", en: "Customer's first message" },
  { key: "doc.number", ref: "doc", kind: "text", ar: "رقم المستند", en: "Document number" },
  { key: "doc.status", ref: "doc", kind: "text", ar: "حالة المستند", en: "Document status" },
  { key: "doc.total", ref: "doc", kind: "number", ar: "إجمالي المستند", en: "Document total" },
  { key: "doc.paid", ref: "doc", kind: "number", ar: "المدفوع", en: "Paid" },
  { key: "doc.balance", ref: "doc", kind: "number", ar: "المتبقي", en: "Left to pay" },
  { key: "doc.currency", ref: "doc", kind: "text", ar: "العملة", en: "Currency" },
  { key: "doc.issue_date", ref: "doc", kind: "date", ar: "تاريخ الإصدار", en: "Issue date" },
  { key: "doc.due_date", ref: "doc", kind: "date", ar: "تاريخ الاستحقاق", en: "Due date" },
  { key: "doc.valid_until", ref: "doc", kind: "date", ar: "صالح حتى", en: "Valid until" },
  { key: "doc.link", ref: "doc", kind: "text", ar: "رابط المستند", en: "Document link" },
  { key: "payment.amount", ref: "payment", kind: "number", ar: "مبلغ الدفعة", en: "Payment amount" },
  { key: "payment.number", ref: "payment", kind: "text", ar: "رقم الإيصال", en: "Receipt number" },
  { key: "payment.link", ref: "payment", kind: "text", ar: "رابط الإيصال", en: "Receipt link" },
  { key: "today", kind: "date", ar: "تاريخ اليوم", en: "Today's date" },
  { key: "company.name", kind: "text", ar: "اسم الشركة", en: "Company name" },
  { key: "company.phone", kind: "text", ar: "هاتف الشركة", en: "Company phone" },
  { key: "company.email", kind: "text", ar: "بريد الشركة", en: "Company email" },
  { key: "company.website", kind: "text", ar: "موقع الشركة", en: "Company website" },
  { key: "company.review_link", kind: "text", ar: "رابط مراجعة جوجل", en: "Google review link" },
];

export const OPS: (T & { op: string; kinds: VarDef["kind"][]; value?: false })[] = [
  { op: "eq", ar: "يساوي", en: "is", kinds: ["text", "number", "date", "bool", "person", "stage", "type", "status"] },
  { op: "neq", ar: "لا يساوي", en: "is not", kinds: ["text", "number", "date", "person", "stage", "type", "status"] },
  { op: "contains", ar: "يحتوي", en: "contains", kinds: ["text"] },
  { op: "not_contains", ar: "لا يحتوي", en: "does not contain", kinds: ["text"] },
  { op: "starts", ar: "يبدأ بـ", en: "starts with", kinds: ["text"] },
  { op: "ends", ar: "ينتهي بـ", en: "ends with", kinds: ["text"] },
  { op: "in", ar: "أحد هذه (بفواصل)", en: "is one of (commas)", kinds: ["text", "number"] },
  { op: "gt", ar: "أكبر من", en: "more than", kinds: ["number"] },
  { op: "gte", ar: "أكبر أو يساوي", en: "at least", kinds: ["number"] },
  { op: "lt", ar: "أصغر من", en: "less than", kinds: ["number"] },
  { op: "lte", ar: "أصغر أو يساوي", en: "at most", kinds: ["number"] },
  { op: "before", ar: "قبل تاريخ", en: "before", kinds: ["date"] },
  { op: "after", ar: "بعد تاريخ", en: "after", kinds: ["date"] },
  { op: "last_days", ar: "خلال آخر (أيام)", en: "in the last (days)", kinds: ["date"] },
  { op: "next_days", ar: "خلال القادم (أيام)", en: "in the next (days)", kinds: ["date"] },
  { op: "set", ar: "غير فارغ", en: "is filled", kinds: ["text", "number", "date", "person"], value: false },
  { op: "unset", ar: "فارغ", en: "is empty", kinds: ["text", "number", "date", "person"], value: false },
];

/** Plain words for what a step did, kept as a code in the run log. */
export const NOTES_TEXT: Record<string, T> = {
  queued: { ar: "في طابور الإرسال", en: "In the sending queue" },
  queued_chat: { ar: "في طابور الإرسال من رقم المحادثة، لأن المسؤول ليس له رقم", en: "In the sending queue from the chat's number, because the responsible employee has none" },
  dnd: { ar: "لم تُرسل: العميل فعّل عدم الإزعاج", en: "Not sent: the customer asked not to be contacted" },
  day_cap: { ar: "لم تُرسل: وصل العميل إلى حد الرسائل الآلية لهذا اليوم", en: "Not sent: the customer reached today's limit of automated messages" },
  no_contact: { ar: "لا يوجد عميل", en: "There is no customer" },
  no_card: { ar: "لا توجد بطاقة", en: "There is no card" },
  no_doc: { ar: "لا يوجد مستند", en: "There is no document" },
  no_payment: { ar: "لا توجد دفعة", en: "There is no payment" },
  no_number: { ar: "لا يوجد رقم واتساب للإرسال منه", en: "No WhatsApp number to send from" },
  no_template: { ar: "القالب محذوف", en: "The template was deleted" },
  no_type: { ar: "سير العمل محذوف", en: "The workflow was deleted" },
  no_person: { ar: "لا يوجد موظف مناسب", en: "Nobody to give it to" },
  empty_text: { ar: "النص فارغ", en: "The text is empty" },
  nothing: { ar: "لا شيء يتغير", en: "Nothing to change" },
  yes: { ar: "تحقق الشرط: نعم", en: "Condition met: yes" },
  no: { ar: "لم يتحقق الشرط: لا", en: "Condition not met: no" },
  waiting: { ar: "ينتظر", en: "Waiting" },
  past: { ar: "الموعد مضى، أكمل فوراً", en: "The time has passed, went on" },
  bad_date: { ar: "لا يوجد تاريخ صالح للانتظار", en: "No valid date to wait for" },
  finance_off: { ar: "المسار غير مسموح له بتسجيل حركات مالية", en: "This flow is not allowed to post to the books" },
  not_in_plan: { ar: "الميزة غير متاحة في باقة الشركة", en: "The feature is not in the company's package" },
  conditions: { ar: "لم تتحقق شروط الدخول", en: "The entry conditions were not met" },
  stop_on: { ar: "توقف تلقائياً: تحقق هدف المسار", en: "Stopped by itself: the flow's goal was reached" },
  loop: { ar: "أُوقف المسار تلقائياً: تشغيل متكرر غير معتاد للعميل نفسه", en: "Switched off by itself: unusual repeated runs for the same customer" },
};
