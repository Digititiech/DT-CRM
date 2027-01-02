/**
 * The public API v1 in one place: every permission (scope) a key can hold and every endpoint,
 * with Arabic and English text. The public reference page (/developers), the key manager and
 * the server's scope check all read this, so they never drift apart. No imports: client-safe.
 */

type T = { ar: string; en: string };
export type ScopeDef = { scope: string } & T;
export type ScopeGroup = { key: string; scopes: ScopeDef[] } & T;

export const SCOPE_GROUPS = [
  {
    key: "contacts", ar: "العملاء", en: "Customers",
    scopes: [
      { scope: "contacts:read", ar: "قراءة العملاء وحقولهم ووسومهم", en: "Read customers, their fields and tags" },
      { scope: "contacts:write", ar: "إضافة العملاء وتعديلهم ووسمهم وتعيين مسؤولهم", en: "Create and update customers, tag them, set their owner" },
      { scope: "contacts:delete", ar: "حذف العملاء نهائياً (طلبات حذف البيانات)", en: "Delete customers for good (data deletion requests)" },
      { scope: "fields:read", ar: "قراءة تعريف حقول العملاء", en: "Read customer field definitions" },
      { scope: "fields:write", ar: "إنشاء حقول العملاء وتعديلها", en: "Create and change customer fields" },
      { scope: "tags:read", ar: "قراءة الوسوم", en: "Read tags" },
      { scope: "tags:write", ar: "إنشاء الوسوم", en: "Create tags" },
    ],
  },
  {
    key: "work", ar: "سير العمل والبطاقات", en: "Workflows and cards",
    scopes: [
      { scope: "workflows:read", ar: "قراءة سير العمل ومراحله وحقوله", en: "Read workflows, their stages and fields" },
      { scope: "cards:read", ar: "قراءة البطاقات", en: "Read cards" },
      { scope: "cards:write", ar: "إضافة البطاقات وتحريكها وإغلاقها وإسنادها", en: "Create, move, close and assign cards" },
      { scope: "notes:read", ar: "قراءة ملاحظات البطاقات", en: "Read card notes" },
      { scope: "notes:write", ar: "إضافة ملاحظات على البطاقات", en: "Add card notes" },
      { scope: "tasks:read", ar: "قراءة المهام", en: "Read tasks" },
      { scope: "tasks:write", ar: "إضافة المهام وتعديلها وإنجازها", en: "Create, update and complete tasks" },
    ],
  },
  {
    key: "messages", ar: "الرسائل والواتساب", en: "Messages and WhatsApp",
    scopes: [
      { scope: "conversations:read", ar: "قراءة المحادثات ورسائلها", en: "Read conversations and their messages" },
      { scope: "conversations:write", ar: "فتح محادثة جديدة، وتعيين المحادثات كمقروءة أو غير مقروءة", en: "Open a new conversation, and mark conversations read or unread" },
      { scope: "messages:send", ar: "إرسال رسائل واتساب (نص أو قالب)", en: "Send WhatsApp messages (text or template)" },
      { scope: "templates:read", ar: "قراءة قوالب الرسائل", en: "Read message templates" },
      { scope: "numbers:read", ar: "قراءة أرقام الواتساب وحالة ربطها", en: "Read WhatsApp numbers and their connection" },
      { scope: "campaigns:read", ar: "قراءة الحملات وتقدّمها", en: "Read campaigns and their progress" },
    ],
  },
  {
    key: "forms", ar: "النماذج", en: "Forms",
    scopes: [
      { scope: "forms:read", ar: "قراءة النماذج وأسئلتها وروابطها العامة", en: "Read forms, their questions and public links" },
      { scope: "forms:write", ar: "إنشاء النماذج وتعديلها وروابطها الشخصية", en: "Create and change forms and their personal links" },
      { scope: "submissions:read", ar: "قراءة إرساليات النماذج وأجوبتها", en: "Read form submissions and their answers" },
    ],
  },
  {
    key: "company", ar: "الشركة", en: "Company",
    scopes: [
      { scope: "users:read", ar: "قراءة الموظفين وأدوارهم", en: "Read employees and their roles" },
      { scope: "reports:read", ar: "قراءة ملخص التقارير", en: "Read the report summary" },
    ],
  },
  {
    key: "automations", ar: "الأتمتة المتقدمة", en: "Advanced automation",
    scopes: [
      { scope: "automations:read", ar: "قراءة المسارات وسجل تشغيلها والسجل العام للأحداث والإجراءات", en: "Read flows, their runs and the registry of events and actions" },
      { scope: "automations:write", ar: "إنشاء مسودات المسارات وتعديلها وفحصها", en: "Create, edit and check flow drafts" },
      { scope: "automations:publish", ar: "نشر المسارات وتشغيلها وإيقافها", en: "Publish flows and switch them on or off" },
      { scope: "automations:run", ar: "بدء مسار لعميل، وإيقاف تشغيل أو إعادته", en: "Start a flow for a customer, stop or retry a run" },
    ],
  },
  {
    key: "finance", ar: "المالية", en: "Finance",
    scopes: [
      { scope: "finance:read", ar: "قراءة عروض الأسعار والفواتير والدفعات والمصروفات والخدمات", en: "Read quotes, invoices, payments, expenses and catalog" },
      { scope: "finance:write", ar: "إنشاء عروض الأسعار والفواتير وإصدارها وتسجيل الدفعات والمصروفات", en: "Create and issue quotes and invoices, record payments and expenses" },
    ],
  },
] as const satisfies readonly ScopeGroup[];

export const API_SCOPES = SCOPE_GROUPS.flatMap((g) => g.scopes.map((s) => s.scope)) as readonly string[];
export type ApiScope = (typeof SCOPE_GROUPS)[number]["scopes"][number]["scope"];
export const scopeLabel = (scope: string, locale: string) => {
  for (const g of SCOPE_GROUPS) for (const s of g.scopes as readonly ScopeDef[]) if (s.scope === scope) return locale === "en" ? s.en : s.ar;
  return scope;
};

export type Param = { name: string; type: string; required?: boolean } & T;
export type Endpoint = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  scope: ApiScope | null;
  query?: Param[];
  body?: Param[];
  example?: string;
  response?: string;
} & T;
export type EndpointGroup = { key: string; intro?: T; endpoints: Endpoint[] } & T;

const pg: Param[] = [
  { name: "limit", type: "1–100", ar: "عدد النتائج (الافتراضي 25)", en: "Results per page (default 25)" },
  { name: "offset", type: "number", ar: "تخطّي هذا العدد", en: "Skip this many" },
];

export const ENDPOINTS: EndpointGroup[] = [
  {
    key: "account", ar: "المفتاح والشركة", en: "Key and company",
    endpoints: [{ method: "GET", path: "/me", scope: null, ar: "الشركة التي يتبع لها المفتاح وصلاحياته وسير العمل", en: "The key's company, its permissions and the workflows" }, { method: "GET", path: "/search", scope: null, ar: "بحث واحد بالاسم أو الرقم في العملاء والمحادثات والبطاقات والمهام وعروض الأسعار والفواتير. يظهر ما تسمح به صلاحيات المفتاح فقط", en: "One search by name or number over customers, chats, cards, tasks, quotes and invoices. Only what the key's permissions allow is returned", query: [{ name: "q", type: "string", required: true, ar: "اسم أو رقم هاتف أو رقم بطاقة أو مستند", en: "A name, phone, card or document number" }] }],
  },
  {
    key: "contacts", ar: "العملاء", en: "Customers",
    endpoints: [
      { method: "GET", path: "/contacts", scope: "contacts:read", ar: "قائمة العملاء أو البحث فيهم", en: "List or search customers", query: [{ name: "phone", type: "string", ar: "تطابق تام للرقم الدولي", en: "Exact international number" }, { name: "q", type: "string", ar: "بحث بالاسم أو البريد أو الرقم", en: "Search name, email or phone" }, { name: "tag", type: "string", ar: "عملاء لهم هذا الوسم", en: "Customers with this tag" }, { name: "owner_user_id", type: "string", ar: "عملاء موظف معيّن", en: "One employee's customers" }, ...pg] },
      { method: "GET", path: "/contacts/{id}", scope: "contacts:read", ar: "عميل واحد مع وسومه ومتابعيه", en: "One customer with tags and followers" },
      { method: "POST", path: "/contacts", scope: "contacts:write", ar: "إضافة عميل، أو تحديث صاحب نفس الرقم", en: "Create a customer, or update the one with the same phone", body: [{ name: "phone", type: "string", required: true, ar: "بالرمز الدولي، مثل ‎+971501234567", en: "International format, e.g. +971501234567" }, { name: "name", type: "string", ar: "الاسم", en: "Name" }, { name: "email", type: "string", ar: "البريد", en: "Email" }, { name: "source", type: "string", ar: "المصدر", en: "Source" }, { name: "custom", type: "object", ar: "قيم الحقول المخصصة بمفتاح الحقل", en: "Custom field values by field key" }, { name: "tags", type: "string[]", ar: "وسوم تُضاف", en: "Tags to add" }], example: '{"phone":"+971501234567","name":"Ahmed","tags":["website"]}' },
      { method: "PATCH", path: "/contacts/{id}", scope: "contacts:write", ar: "تعديل عميل: الاسم، البريد، الحقول، عدم الإزعاج، الأرشفة، المسؤول", en: "Update a customer: name, email, fields, do-not-disturb, archive, owner", body: [{ name: "name", type: "string", ar: "الاسم", en: "Name" }, { name: "email", type: "string", ar: "البريد", en: "Email" }, { name: "custom", type: "object", ar: "تُدمج مع القيم الحالية", en: "Merged into current values" }, { name: "do_not_disturb", type: "boolean", ar: "إيقاف الرسائل الجماعية والتلقائية", en: "Stop bulk and automated messages" }, { name: "archived", type: "boolean", ar: "أرشفة أو إلغاء الأرشفة", en: "Archive or unarchive" }, { name: "owner_user_id", type: "string | null", ar: "المسؤول؛ تنتقل معه بطاقاته المفتوحة", en: "Owner; their open cards move with them" }] },
      { method: "DELETE", path: "/contacts/{id}", scope: "contacts:delete", ar: "حذف العميل وكل بياناته نهائياً", en: "Delete the customer and all their data for good" },
      { method: "POST", path: "/contacts/{id}/tags", scope: "contacts:write", ar: "إضافة وسوم", en: "Add tags", body: [{ name: "tags", type: "string[]", required: true, ar: "أسماء الوسوم", en: "Tag names" }] },
      { method: "DELETE", path: "/contacts/{id}/tags", scope: "contacts:write", ar: "إزالة وسوم", en: "Remove tags", body: [{ name: "tags", type: "string[]", required: true, ar: "أسماء الوسوم", en: "Tag names" }] },
      { method: "GET", path: "/fields", scope: "fields:read", ar: "حقول العملاء المخصصة (المفتاح، النوع، الخيارات)", en: "Customer custom fields (key, type, options)" },
      { method: "POST", path: "/fields", scope: "fields:write", ar: "إنشاء حقل للعميل، ثم استخدمه في أي نموذج بنفس المفتاح", en: "Create a customer field, then use it in any form by its key", body: [{ name: "key", type: "string", required: true, ar: "المفتاح: حروف إنجليزية صغيرة وأرقام و _", en: "The key: small English letters, digits and _" }, { name: "label", type: "string", required: true, ar: "الاسم باللغتين. أو label_ar و label_en لكل لغة", en: "The name in both languages. Or label_ar and label_en for each" }, { name: "type", type: "text | textarea | number | phone | email | date | select | checkbox | file | money", ar: "النوع (الافتراضي text)", en: "The type (default text)" }, { name: "options", type: "string[] | object[]", ar: "الخيارات للنوعين select و checkbox: نص، أو {value, label}. مربع اختيار بلا خيارات يعني مربعاً واحداً يُؤشَّر", en: "Choices for select and checkbox: text, or {value, label}. A checkbox with none is a single box to tick" }, { name: "order", type: "number", ar: "ترتيب الحقل في ملف العميل، يبدأ من 1", en: "Its place in the customer file, from 1" }, { name: "pinned", type: "boolean", ar: "يظهر أعلى ملف العميل بدل «المزيد»", en: "Shown at the top of the customer file rather than under “More”" }], example: '{"key":"area","label_ar":"المنطقة","label_en":"Area","type":"select","options":["أبوظبي","دبي","العين"]}' },
      { method: "PATCH", path: "/fields/{key}", scope: "fields:write", ar: "تعديل اسم حقل أو خياراته أو ترتيبه. المفتاح والنوع لا يتغيران، وقيم العملاء تبقى محفوظة", en: "Change a field’s name, choices or place. Its key and type never change, and customers’ values stay stored", body: [{ name: "label", type: "string", ar: "الاسم باللغتين، أو label_ar / label_en", en: "The name in both languages, or label_ar / label_en" }, { name: "options", type: "string[] | object[]", ar: "قائمة الخيارات كاملة، بدل السابقة", en: "The whole list of choices, in place of the old one" }, { name: "order", type: "number", ar: "ترتيب الحقل في ملف العميل، يبدأ من 1", en: "Its place in the customer file, from 1" }, { name: "pinned", type: "boolean", ar: "يظهر أعلى ملف العميل بدل «المزيد»", en: "Shown at the top of the customer file rather than under “More”" }], example: '{"options":["أبوظبي","دبي","العين","الشارقة"]}' },
      { method: "GET", path: "/tags", scope: "tags:read", ar: "كل الوسوم", en: "All tags" },
      { method: "POST", path: "/tags", scope: "tags:write", ar: "إنشاء وسم", en: "Create a tag", body: [{ name: "name", type: "string", required: true, ar: "اسم الوسم", en: "Tag name" }] },
    ],
  },
  {
    key: "work", ar: "سير العمل والبطاقات والمهام", en: "Workflows, cards and tasks",
    endpoints: [
      { method: "GET", path: "/workflows", scope: "workflows:read", ar: "سير العمل بمراحله وحقوله وحالات الإغلاق وأسبابها", en: "Workflows with stages, fields, close statuses and reasons" },
      { method: "GET", path: "/cards", scope: "cards:read", ar: "قائمة البطاقات. source مصدر البطاقة: staff أو form_staff أو form_link أو form_embed أو automation أو api أو import، و created_by الموظف الذي أنشأها من داخل النظام", en: "List cards. source says where a card came from: staff, form_staff, form_link, form_embed, automation, api or import; created_by is the employee who made it inside the program", query: [{ name: "type", type: "string", ar: "مفتاح سير العمل", en: "Workflow key" }, { name: "status", type: "open | won | lost | abandoned", ar: "الحالة", en: "Status" }, { name: "stage", type: "string", ar: "المرحلة", en: "Stage" }, { name: "contact_id", type: "string", ar: "بطاقات عميل", en: "One customer's cards" }, ...pg] },
      { method: "GET", path: "/cards/{ref}", scope: "cards:read", ar: "بطاقة برقمها", en: "One card by its number" },
      { method: "POST", path: "/cards", scope: "cards:write", ar: "إنشاء بطاقة (ويُنشأ العميل إن لم يوجد)", en: "Create a card (and the customer if new)", body: [{ name: "type", type: "string", required: true, ar: "مفتاح سير العمل", en: "Workflow key" }, { name: "contact_id | phone", type: "string", required: true, ar: "العميل", en: "The customer" }, { name: "title", type: "string", ar: "العنوان", en: "Title" }, { name: "stage", type: "string", ar: "المرحلة (الأولى افتراضياً)", en: "Stage (first by default)" }, { name: "data", type: "object", ar: "حقول البطاقة", en: "Card fields" }], example: '{"type":"sales","phone":"+971501234567","title":"Website lead"}' },
      { method: "PATCH", path: "/cards/{ref}", scope: "cards:write", ar: "تحريك المرحلة أو الإغلاق بسبب أو تعديل الحقول أو الإسناد", en: "Move stage, close with a reason, update fields or assign", body: [{ name: "stage", type: "string", ar: "المرحلة", en: "Stage" }, { name: "status", type: "string", ar: "الحالة", en: "Status" }, { name: "reason", type: "string", ar: "سبب الإغلاق إن كان مطلوباً", en: "Close reason when required" }, { name: "data", type: "object", ar: "تُدمج مع الحقول الحالية", en: "Merged into current fields" }, { name: "assignee_user_id", type: "string", ar: "المسؤول؛ يصبح مسؤول العميل أيضاً", en: "Assignee; also becomes the customer's owner" }] },
      { method: "GET", path: "/cards/{ref}/notes", scope: "notes:read", ar: "ملاحظات البطاقة", en: "Card notes" },
      { method: "POST", path: "/cards/{ref}/notes", scope: "notes:write", ar: "إضافة ملاحظة", en: "Add a note", body: [{ name: "body", type: "string", required: true, ar: "نص الملاحظة", en: "Note text" }] },
      { method: "GET", path: "/tasks", scope: "tasks:read", ar: "قائمة المهام", en: "List tasks", query: [{ name: "status", type: "open | done", ar: "الحالة", en: "Status" }, { name: "assignee_user_id", type: "string", ar: "مهام موظف", en: "One employee's tasks" }, { name: "contact_id", type: "string", ar: "مهام عميل", en: "One customer's tasks" }, ...pg] },
      { method: "POST", path: "/tasks", scope: "tasks:write", ar: "إنشاء مهمة", en: "Create a task", body: [{ name: "title", type: "string", required: true, ar: "العنوان", en: "Title" }, { name: "assignee_user_id", type: "string", required: true, ar: "الموظف", en: "Employee" }, { name: "due_at", type: "ISO date-time", ar: "الموعد", en: "Due" }, { name: "notes", type: "string", ar: "تفاصيل", en: "Details" }, { name: "contact_id", type: "string", ar: "العميل", en: "Customer" }, { name: "card_ref", type: "number", ar: "البطاقة", en: "Card" }] },
      { method: "PATCH", path: "/tasks/{id}", scope: "tasks:write", ar: "تعديل مهمة أو إنجازها", en: "Update or complete a task", body: [{ name: "done", type: "boolean", ar: "منجزة", en: "Done" }, { name: "title", type: "string", ar: "العنوان", en: "Title" }, { name: "due_at", type: "ISO date-time | null", ar: "الموعد", en: "Due" }, { name: "notes", type: "string", ar: "تفاصيل", en: "Details" }] },
    ],
  },
  {
    key: "messages", ar: "الرسائل والواتساب", en: "Messages and WhatsApp",
    endpoints: [
      { method: "GET", path: "/conversations", scope: "conversations:read", ar: "محادثة واحدة لكل عميل، الأحدث أولاً. channels فيها كل رقم أو بريد تواصل عليه، و unread رسائله التي لم يقرأها الموظف المسؤول", en: "One conversation per customer, newest first. channels lists every number or mailbox they used; unread is what the responsible employee has not read", query: [{ name: "contact_id", type: "string", ar: "محادثة عميل", en: "One customer's conversation" }, { name: "number_id", type: "string", ar: "من تواصلوا على رقم", en: "Customers who used a number" }, { name: "unread", type: "true", ar: "غير المقروءة فقط", en: "Unread only" }, ...pg] },
      { method: "POST", path: "/conversations", scope: "conversations:write", ar: "فتح محادثة العميل على رقم تختاره. إن كانت موجودة تعود نفسها و created تكون false. لا يُرسل شيء", en: "Open the customer's conversation on a number you choose. If it exists the same one comes back with created false. Nothing is sent", body: [{ name: "contact_id | phone", type: "string", required: true, ar: "العميل", en: "The customer" }, { name: "number_id", type: "string", required: true, ar: "رقم واتساب الشركة، من GET /numbers", en: "The company's WhatsApp number, from GET /numbers" }] },
      { method: "GET", path: "/conversations/{id}/messages", scope: "conversations:read", ar: "كل رسائل العميل من كل الأرقام (الأحدث أولاً)، ومع كل رسالة رقمها ومن أرسلها ووقت الوصول والقراءة", en: "All the customer's messages over every number (newest first), each with its number, sender, delivery and read times", query: pg },
      { method: "POST", path: "/conversations/{id}/read", scope: "conversations:write", ar: "تعيين المحادثة كمقروءة، ويظهر ذلك للعميل في واتساب", en: "Mark the conversation read; the customer sees it on WhatsApp" },
      { method: "DELETE", path: "/conversations/{id}/read", scope: "conversations:write", ar: "إعادتها إلى غير المقروءة عندنا فقط", en: "Make it unread again, on our side only" },
      { method: "POST", path: "/messages", scope: "messages:send", ar: "إرسال نص أو قالب لعميل موجود، بالتدريج وفي ساعات العمل", en: "Send text or a template to an existing customer, paced and in working hours", body: [{ name: "contact_id | phone", type: "string", required: true, ar: "العميل", en: "The customer" }, { name: "text", type: "string", ar: "النص (حتى 4000 حرف)", en: "Text (up to 4000 characters)" }, { name: "template_id", type: "string", ar: "بدل النص: قالب تُملأ متغيراته", en: "Instead of text: a template, variables filled in" }, { name: "from", type: "chat | owner | number id", ar: "رقم الإرسال: المحادثة الحالية (الافتراضي)، أو رقم الموظف المسؤول، أو رقم محدد", en: "The number to send from: the current chat (default), the responsible employee's, or a given number" }], example: '{"phone":"+971501234567","text":"Your appointment is confirmed"}' },
      { method: "GET", path: "/messages/waiting", scope: "conversations:read", ar: "الرسائل الآلية المنتظرة التي لم تُرسل بعد، حسب الرقم والمصدر", en: "Automatic messages not sent yet, by number and origin" },
      { method: "DELETE", path: "/messages/waiting", scope: "messages:send", ar: "إلغاء الرسائل الآلية المنتظرة. لا يمس ما جدوله الموظفون ولا الحملات", en: "Cancel waiting automatic messages. What employees scheduled and campaigns are not touched", query: [{ name: "origin", type: "automation | api | finance", ar: "مصدرها", en: "Who wrote them" }, { name: "number_id", type: "string", ar: "رقم واحد فقط", en: "One number only" }, { name: "all", type: "boolean", ar: "true لإلغاء الكل", en: "true to cancel all" }] },
      { method: "GET", path: "/templates", scope: "templates:read", ar: "قوالب الرسائل", en: "Message templates" },
      { method: "GET", path: "/numbers", scope: "numbers:read", ar: "أرقام الواتساب ونوعها وحالة ربطها. link_refused: سبب رفض آخر ربط (in_use: الرقم مرتبط بحساب آخر، own: هو رقم آخر في شركتك)", en: "WhatsApp numbers, their type and connection. link_refused: why the last link was refused (in_use: linked to another account, own: another number of your company)" },
      { method: "GET", path: "/campaigns", scope: "campaigns:read", ar: "الحملات وحالتها وتقدّمها", en: "Campaigns, their status and progress" },
    ],
  },
  {
    key: "forms", ar: "النماذج", en: "Forms",
    intro: {
      ar: "النموذج مستقل أو مرتبط بسير عمل. جواب كل سؤال يُحفظ حسب maps_to: بيانات العميل (contact.name و contact.phone و contact.email)، أو حقل له مثل contact.custom.city، أو حقل في البطاقة مثل item.priority أو عنوانها item.title، أو مع الإرسالية فقط (none). إذا لم ترسله يُختار من المفتاح: name و phone و email لبيانات العميل، وإلا فحقل العميل أو حقل سير العمل الذي له المفتاح نفسه. كل إرسالية تطلق الحدث form.submitted للأتمتة والـ webhooks.",
      en: "A form stands alone or belongs to a workflow. Each answer is saved by its maps_to: the customer's details (contact.name, contact.phone, contact.email), one of their fields (contact.custom.<key>), a field of the card (item.<key>, item.title), or with the submission only (none). Left out, it is chosen by the key: name, phone and email are the customer's details; otherwise the customer or workflow field with the same key. Every submission fires form.submitted for automation and webhooks.",
    },
    endpoints: [
      { method: "GET", path: "/forms", scope: "forms:read", ar: "النماذج وروابطها العامة", en: "Forms and their public links" },
      { method: "GET", path: "/forms/{id}", scope: "forms:read", ar: "نموذج واحد: أسئلته كما حُفظت، ورابطه العام، ورابط التضمين وكوده", en: "One form: its questions as saved, its public link, and the embed link and code" },
      { method: "POST", path: "/forms", scope: "forms:write", ar: "إنشاء نموذج، مستقل أو مرتبط بسير عمل", en: "Create a form, on its own or for a workflow", body: [{ name: "name", type: "string", required: true, ar: "اسم النموذج", en: "The form’s name" }, { name: "fields", type: "object[]", required: true, ar: "الأسئلة: key و label (أو label_ar و label_en) و type و required و options و maps_to. لا بد من سؤال للهاتف. مع PATCH ترسل القائمة كاملة", en: "The questions: key, label (or label_ar and label_en), type, required, options, maps_to. One must be the phone. With PATCH, send the whole list" }, { name: "workflow_key", type: "string | null", ar: "سير العمل الذي يفتح النموذج بطاقة فيه. بدونه النموذج مستقل، وتُحفظ إرسالياته على العميل", en: "The workflow in which it opens a card. Without it the form stands alone and its submissions are kept with the customer" }, { name: "create_missing_fields", type: "boolean", ar: "true ينشئ الحقول غير الموجودة كحقول للعميل. بدونها يُرفض الطلب ويُذكر الناقص", en: "true creates fields that don’t exist as customer fields. Without it the request is refused and names them" }, { name: "active", type: "boolean", ar: "يستقبل الردود (الافتراضي true)", en: "Takes answers (default true)" }, { name: "thank_you_message", type: "string", ar: "رسالة الشكر باللغتين، أو _ar / _en", en: "The thank-you message in both languages, or _ar / _en" }, { name: "duplicate_rule", type: "company | phone | email | both | allow", ar: "متى يُعدّ المرسل عميلاً موجوداً. company قاعدة الشركة، وهي الافتراضي", en: "When the sender counts as an existing customer. company is the company’s own rule, the default" }, { name: "title / intro", type: "string", ar: "العنوان والمقدمة، أو _ar / _en", en: "Title and introduction, or _ar / _en" }, { name: "slug", type: "string", ar: "آخر جزء من الرابط، بالإنجليزية", en: "The last part of the link, in English" }, { name: "tag", type: "string", ar: "وسم يُضاف لمن يعبئه", en: "A tag for whoever fills it in" }, { name: "card_title_template", type: "string", ar: "عنوان البطاقة، مثل {phone} | {answer.city}", en: "The card’s title, e.g. {phone} | {answer.city}" }], example: '{"name":"Contact us","title_ar":"تواصل معنا","title_en":"Contact us","fields":[{"key":"name","label_ar":"الاسم","label_en":"Name","type":"text","required":true},{"key":"phone","label_ar":"الهاتف","label_en":"Phone","type":"phone","required":true},{"key":"city","label_ar":"المدينة","label_en":"City","type":"select","options":["أبوظبي","دبي"]},{"key":"message","label_ar":"رسالتك","label_en":"Message","type":"textarea","maps_to":"none"}],"thank_you_message_ar":"وصلتنا رسالتك.","thank_you_message_en":"We got your message."}', response: '{"data":{"id":"5d0c…","name":"Contact us","slug":"contact-us","active":true,"url":"https://app.dtcrm.cloud/f/your-company/contact-us","embed_url":"https://app.dtcrm.cloud/f/your-company/contact-us?embed=1","embed_code":"<iframe …>","workflow_key":null,"duplicate_rule":"company","fields":[{"key":"phone","label_ar":"الهاتف","label_en":"Phone","type":"phone","required":true,"options":[],"maps_to":"contact.phone"}]}}' },
      { method: "PATCH", path: "/forms/{id}", scope: "forms:write", ar: "تعديل نموذج: ما لا ترسله يبقى كما هو، والرابط لا يتغير بتغيير الاسم", en: "Change a form: what you leave out stays, and a new name doesn’t change the link", body: [{ name: "name", type: "string", ar: "اسم النموذج", en: "The form’s name" }, { name: "fields", type: "object[]", ar: "الأسئلة: key و label (أو label_ar و label_en) و type و required و options و maps_to. لا بد من سؤال للهاتف. مع PATCH ترسل القائمة كاملة", en: "The questions: key, label (or label_ar and label_en), type, required, options, maps_to. One must be the phone. With PATCH, send the whole list" }, { name: "workflow_key", type: "string | null", ar: "سير العمل الذي يفتح النموذج بطاقة فيه. بدونه النموذج مستقل، وتُحفظ إرسالياته على العميل", en: "The workflow in which it opens a card. Without it the form stands alone and its submissions are kept with the customer" }, { name: "create_missing_fields", type: "boolean", ar: "true ينشئ الحقول غير الموجودة كحقول للعميل. بدونها يُرفض الطلب ويُذكر الناقص", en: "true creates fields that don’t exist as customer fields. Without it the request is refused and names them" }, { name: "active", type: "boolean", ar: "يستقبل الردود (الافتراضي true)", en: "Takes answers (default true)" }, { name: "thank_you_message", type: "string", ar: "رسالة الشكر باللغتين، أو _ar / _en", en: "The thank-you message in both languages, or _ar / _en" }, { name: "duplicate_rule", type: "company | phone | email | both | allow", ar: "متى يُعدّ المرسل عميلاً موجوداً. company قاعدة الشركة، وهي الافتراضي", en: "When the sender counts as an existing customer. company is the company’s own rule, the default" }, { name: "title / intro", type: "string", ar: "العنوان والمقدمة، أو _ar / _en", en: "Title and introduction, or _ar / _en" }, { name: "slug", type: "string", ar: "آخر جزء من الرابط، بالإنجليزية", en: "The last part of the link, in English" }, { name: "tag", type: "string", ar: "وسم يُضاف لمن يعبئه", en: "A tag for whoever fills it in" }, { name: "card_title_template", type: "string", ar: "عنوان البطاقة، مثل {phone} | {answer.city}", en: "The card’s title, e.g. {phone} | {answer.city}" }], example: '{"active":false}' },
      { method: "POST", path: "/forms/{id}/personal-link", scope: "forms:write", ar: "رابط شخصي موقّع لعميل: يصل الرد إلى ملفه حتى لو كتب رقماً آخر", en: "A signed link for one customer: the answer reaches their file even if they type another number", body: [{ name: "contact_id | phone", type: "string", required: true, ar: "العميل", en: "The customer" }], example: '{"phone":"+971501234567"}' },
      { method: "GET", path: "/forms/{id}/submissions", scope: "submissions:read", ar: "إرساليات النموذج، الأحدث أولاً، بأجوبتها ورقم البطاقة إن فُتحت", en: "A form’s submissions, newest first, with the answers and the card if one was opened", query: [{ name: "since", type: "date", ar: "من هذا التاريخ", en: "From this date" }, ...pg] },
    ],
  },
  {
    key: "company", ar: "الشركة", en: "Company",
    endpoints: [
      { method: "GET", path: "/users", scope: "users:read", ar: "الموظفون وأدوارهم، وأي محادثات يقرأ كل منهم (reads_chats: all أو numbers أو own أو none)", en: "Employees, their roles, and whose chats each one reads (reads_chats: all, numbers, own or none)" },
      { method: "GET", path: "/reports/overview", scope: "reports:read", ar: "أرقام الفترة: العملاء الجدد، البطاقات، الرسائل، زمن أول رد", en: "Period figures: new customers, cards, messages, first-reply time", query: [{ name: "range", type: "today | yesterday | 7d | 30d | 90d | month | lastmonth | year", ar: "فترة جاهزة (الافتراضي 30d)", en: "A ready period (default 30d)" }, { name: "from", type: "YYYY-MM-DD", ar: "من", en: "From" }, { name: "to", type: "YYYY-MM-DD", ar: "إلى", en: "To" }] },
    ],
  },
  {
    key: "automations", ar: "الأتمتة المتقدمة (المسارات)", en: "Advanced automation (flows)",
    endpoints: [
      { method: "GET", path: "/automation-registry", scope: "automations:read", ar: "كل الأحداث والإجراءات والمتغيرات وأنواع الشروط المتاحة، بأسمائها ووصفها", en: "Every event, action, variable and operator available, with names and descriptions" },
      { method: "GET", path: "/automations", scope: "automations:read", ar: "المسارات وحالتها وعدد تشغيلها", en: "Flows, their state and run counts" },
      { method: "GET", path: "/automations/{id}", scope: "automations:read", ar: "مسار كامل: المنشور والمسودة وما ينقصها", en: "One flow: the published version, the draft and what it still lacks" },
      { method: "POST", path: "/automations", scope: "automations:write", ar: "إنشاء مسودة", en: "Create a draft", body: [{ name: "name", type: "string", required: true, ar: "اسم المسار", en: "Flow name" }, { name: "definition", type: "object", ar: "البداية والشروط والخطوات والخيارات", en: "Trigger, conditions, steps and options" }], example: '{"name":"Welcome","definition":{"trigger":{"kind":"event","event":"contact.created"},"steps":[{"type":"wait","with":{"amount":1,"unit":"hours"}},{"type":"add_tag","with":{"tag":"new"}}]}}' },
      { method: "PATCH", path: "/automations/{id}", scope: "automations:write", ar: "تعديل المسودة؛ المنشور لا يتغير حتى تنشر", en: "Edit the draft; what is live does not change until you publish", body: [{ name: "name", type: "string", ar: "الاسم", en: "Name" }, { name: "definition", type: "object", ar: "التعريف كاملاً", en: "The whole definition" }] },
      { method: "POST", path: "/automations/{id}/validate", scope: "automations:write", ar: "فحص المسودة أو تعريف ترسله، دون حفظ", en: "Check the draft, or a definition you send, without saving", body: [{ name: "definition", type: "object", ar: "اختياري: تعريف غير محفوظ", en: "Optional: an unsaved definition" }] },
      { method: "POST", path: "/automations/{id}/publish", scope: "automations:publish", ar: "نشر المسودة كإصدار جديد وتشغيله", en: "Publish the draft as a new version and switch it on" },
      { method: "POST", path: "/automations/{id}/enable", scope: "automations:publish", ar: "تشغيل المسار بإصداره المنشور", en: "Switch the published flow on" },
      { method: "POST", path: "/automations/{id}/disable", scope: "automations:publish", ar: "إيقاف المسار؛ ما كان منتظراً يبقى مكانه", en: "Switch the flow off; waiting runs keep their place" },
      { method: "GET", path: "/automations/{id}/versions", scope: "automations:read", ar: "الإصدارات المنشورة", en: "Published versions" },
      { method: "POST", path: "/automations/{id}/run", scope: "automations:run", ar: "بدء المسار لعميل أو بطاقة أو مستند. أرسل الترويسة Idempotency-Key حتى لا يبدأ مرتين إذا أعدت الطلب", en: "Start the flow for a customer, card or document. Send an Idempotency-Key header so a repeated request never starts it twice", body: [{ name: "contact_id | phone", type: "string", ar: "العميل", en: "The customer" }, { name: "card_ref", type: "number", ar: "البطاقة", en: "The card" }, { name: "document_id", type: "string", ar: "المستند المالي", en: "The finance document" }] },
      { method: "GET", path: "/automation-runs", scope: "automations:read", ar: "عمليات التشغيل، الأحدث أولاً", en: "Runs, newest first", query: [{ name: "automation_id", type: "string", ar: "مسار معيّن", en: "One flow" }, { name: "contact_id", type: "string", ar: "عميل معيّن", en: "One customer" }, { name: "status", type: "queued | waiting | done | skipped | failed | cancelled", ar: "الحالة", en: "Status" }, ...pg] },
      { method: "GET", path: "/automation-runs/{id}", scope: "automations:read", ar: "تشغيل واحد بخطواته ونتائجها", en: "One run with its steps and results" },
      { method: "POST", path: "/automation-runs/{id}/cancel", scope: "automations:run", ar: "إيقاف تشغيل جارٍ", en: "Stop a run that is still going" },
      { method: "POST", path: "/automation-runs/{id}/retry", scope: "automations:run", ar: "إعادة تشغيل فاشل من الخطوة التي فشلت", en: "Retry a failed run from the step that failed" },
    ],
  },
  {
    key: "finance", ar: "المالية", en: "Finance",
    endpoints: [
      { method: "GET", path: "/finance/documents", scope: "finance:read", ar: "عروض الأسعار أو الفواتير أو الإشعارات الدائنة", en: "Quotes, invoices or credit notes", query: [{ name: "kind", type: "quote | invoice | credit_note", required: true, ar: "النوع", en: "Kind" }, { name: "status", type: "string", ar: "الحالة (open و overdue للفواتير)", en: "Status (open and overdue for invoices)" }, { name: "contact_id", type: "string", ar: "مستندات عميل", en: "One customer's documents" }] },
      { method: "GET", path: "/finance/documents/{id}", scope: "finance:read", ar: "مستند مع بنوده ودفعاته ورابط العميل", en: "A document with lines, payments and the customer link" },
      { method: "POST", path: "/finance/documents", scope: "finance:write", ar: "إنشاء عرض سعر أو فاتورة (مسودة، أو إصدار مباشر)", en: "Create a quote or invoice (draft, or issue at once)", body: [{ name: "kind", type: "quote | invoice", required: true, ar: "النوع", en: "Kind" }, { name: "contact_id | phone", type: "string", required: true, ar: "العميل", en: "The customer" }, { name: "lines", type: "{description, qty, unit_price, discount_pct? | discount_amount?, tax_rate?}[]", required: true, ar: "البنود، ولكل بند خصم بنسبة أو بمبلغ ثابت", en: "Lines; each may have a discount in percent or as a fixed amount" }, { name: "discount_pct | discount_amount", type: "decimal string", ar: "خصم على الإجمالي بعد خصم البنود وقبل الضريبة", en: "A discount on the whole document, after the lines' own and before tax" }, { name: "discount_reason", type: "string", ar: "سبب الخصم، داخلي لا يُطبع", en: "Why; internal, never printed" }, { name: "issue", type: "boolean", ar: "يصدر برقم نهائي فوراً", en: "Issue with a final number at once" }, { name: "card_ref", type: "number", ar: "ربط ببطاقة", en: "Link to a card" }, { name: "notes / terms", type: "string", ar: "نصوص", en: "Texts" }], example: '{"kind":"invoice","phone":"+971501234567","issue":true,"lines":[{"description":"Service","qty":1,"unit_price":"1500"}]}' },
      { method: "POST", path: "/finance/documents/{id}/issue", scope: "finance:write", ar: "إصدار مسودة", en: "Issue a draft" },
      { method: "POST", path: "/finance/documents/{id}/payments", scope: "finance:write", ar: "تسجيل دفعة على فاتورة", en: "Record a payment on an invoice", body: [{ name: "amount", type: "decimal string", required: true, ar: "المبلغ", en: "Amount" }, { name: "method", type: "cash | bank_transfer | card | cheque | online | other", required: true, ar: "الطريقة", en: "Method" }, { name: "date", type: "YYYY-MM-DD", ar: "التاريخ", en: "Date" }, { name: "reference", type: "string", ar: "المرجع", en: "Reference" }] },
      { method: "POST", path: "/finance/documents/{id}/invoice", scope: "finance:write", ar: "تحويل عرض سعر إلى مسودة فاتورة بنفس البنود", en: "Turn a quote into a draft invoice with the same lines" },
      { method: "POST", path: "/finance/documents/{id}/send", scope: "finance:write", ar: "إرسال رابط المستند للعميل، أو تذكير بسداد فاتورة، على واتساب أو بالبريد", en: "Send the document's link, or a payment reminder, by WhatsApp or email", body: [{ name: "kind", type: "document | reminder", ar: "التذكير لفاتورة لم تُسدَّد، ويحتاج نصاً هنا أو في إعدادات المالية", en: "A reminder is for an unpaid invoice and needs a text here or in finance settings" }, { name: "channel", type: "whatsapp | email", ar: "طريقة الإرسال (واتساب إن لم تُذكر)", en: "How to send (WhatsApp when left out)" }, { name: "email", type: "string", ar: "البريد (بريد العميل إن لم يُذكر)", en: "The address (the customer's when left out)" }, { name: "text", type: "string", ar: "نص قبل الرابط (اختياري)", en: "Text before the link (optional)" }] },
      { method: "POST", path: "/finance/documents/{id}/delivery", scope: "finance:write", ar: "سند تسليم بكل ما لم يُسلَّم من الفاتورة", en: "A delivery note for everything the invoice still has to deliver", body: [{ name: "notes", type: "string", ar: "ملاحظات", en: "Notes" }] },
      { method: "POST", path: "/finance/payments/{id}/send", scope: "finance:write", ar: "إرسال رابط إيصال دفعة للعميل على واتساب", en: "Send a payment's receipt link to the customer on WhatsApp" },
      { method: "GET", path: "/finance/statement", scope: "finance:read", ar: "كشف حساب عميل: الرصيد السابق والحركة والمستحق، بعملة واحدة", en: "A customer's statement: opening balance, entries and amount due, in one currency", query: [{ name: "contact_id", type: "string", required: true, ar: "العميل", en: "The customer" }, { name: "from", type: "YYYY-MM-DD", required: true, ar: "من", en: "From" }, { name: "to", type: "YYYY-MM-DD", required: true, ar: "إلى", en: "To" }, { name: "currency", type: "string", ar: "عملة أخرى غير عملة الشركة", en: "A currency other than the company's" }] },
      { method: "GET", path: "/finance/expenses", scope: "finance:read", ar: "المصروفات", en: "Expenses", query: [{ name: "from", type: "YYYY-MM-DD", ar: "من", en: "From" }, { name: "to", type: "YYYY-MM-DD", ar: "إلى", en: "To" }] },
      { method: "POST", path: "/finance/expenses", scope: "finance:write", ar: "تسجيل مصروف", en: "Record an expense", body: [{ name: "account_code", type: "string", required: true, ar: "رمز نوع المصروف، مثل 6000", en: "Expense category code, e.g. 6000" }, { name: "net", type: "decimal string", required: true, ar: "المبلغ قبل الضريبة", en: "Amount before VAT" }, { name: "tax", type: "decimal string", ar: "ضريبة المدخلات", en: "Input VAT" }, { name: "paid_from", type: "cash | bank", ar: "دُفع من", en: "Paid from" }, { name: "supplier", type: "string", ar: "المورد", en: "Supplier" }, { name: "date", type: "YYYY-MM-DD", ar: "التاريخ", en: "Date" }] },
      { method: "GET", path: "/finance/items", scope: "finance:read", ar: "الخدمات والمنتجات", en: "Products and services" },
      { method: "POST", path: "/finance/items", scope: "finance:write", ar: "إضافة خدمة أو منتج", en: "Add a product or service", body: [{ name: "name", type: "string", required: true, ar: "الاسم", en: "Name" }, { name: "price", type: "decimal string", required: true, ar: "السعر", en: "Price" }, { name: "tax_rate", type: "number", ar: "الضريبة %", en: "VAT %" }, { name: "unit", type: "string", ar: "الوحدة", en: "Unit" }] },
    ],
  },
];
