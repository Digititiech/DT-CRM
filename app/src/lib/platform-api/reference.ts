/**
 * The platform API in one place: scopes, events and every endpoint, in Arabic and English. The key manager,
 * the reference page, the OpenAPI file and the server itself all read this. Client-safe: no imports.
 */
type T = { ar: string; en: string };

export const PLATFORM_SCOPE_GROUPS = [
  {
    key: "companies", ar: "الشركات", en: "Companies",
    scopes: [
      { scope: "companies:read", ar: "قراءة الشركات واشتراكاتها وأرقامها واستخدامها", en: "Read companies, subscriptions, numbers and usage" },
      { scope: "companies:write", ar: "إنشاء الشركات وتغيير الباقة والمزايا والتواريخ", en: "Create companies; change package, features and dates" },
      { scope: "companies:lifecycle", ar: "إيقاف الشركات مؤقتاً أو نهائياً واستئنافها", en: "Pause, stop, resume and reactivate companies" },
      { scope: "companies:delete", ar: "نقل الشركات إلى المحذوفات واستعادتها", en: "Move companies to the bin and restore them" },
      { scope: "company_settings:read", ar: "قراءة إعدادات الشركات", en: "Read companies' settings" },
      { scope: "company_settings:write", ar: "تعديل إعدادات الشركات", en: "Change companies' settings" },
      { scope: "company_keys", ar: "إنشاء مفاتيح API داخل الشركات وإلغاؤها", en: "Create and revoke API keys inside companies" },
      { scope: "imports", ar: "تشغيل الاستيراد ومتابعته", en: "Start and follow imports" },
    ],
  },
  {
    key: "users", ar: "المستخدمون", en: "Users",
    scopes: [
      { scope: "users:read", ar: "قراءة المستخدمين وشركاتهم وأدوارهم", en: "Read users, their companies and roles" },
      { scope: "users:write", ar: "إضافة المستخدمين وتعديلهم وإسنادهم إلى الشركات وصلاحياتهم", en: "Add and change users, their companies and permissions" },
      { scope: "users:access", ar: "تعيين كلمات المرور وإرسال روابطها وتسجيل الخروج", en: "Set passwords, send links and sign users out" },
      { scope: "users:delete", ar: "إزالة المستخدمين من الشركات", en: "Remove users from companies" },
    ],
  },
  {
    key: "platform", ar: "المنصة", en: "Platform",
    scopes: [
      { scope: "plans:read", ar: "قراءة الباقات وأسعارها", en: "Read packages and prices" },
      { scope: "plans:write", ar: "تعديل الباقات وأسعارها وعروضها", en: "Change packages, prices and offers" },
      { scope: "settings:read", ar: "قراءة إعدادات المنصة", en: "Read platform settings" },
      { scope: "settings:write", ar: "تعديل إعدادات المنصة وشريط الإعلان", en: "Change platform settings and the announcement bar" },
      { scope: "reports:read", ar: "قراءة تقارير المنصة", en: "Read platform reports" },
      { scope: "audit:read", ar: "قراءة سجل المنصة", en: "Read the platform log" },
      { scope: "system:read", ar: "قراءة حالة النظام والنسخ الاحتياطي", en: "Read system and backup status" },
      { scope: "system:write", ar: "طلب نسخة احتياطية وإدارة الحساب التجريبي", en: "Request a backup and manage the demo account" },
      { scope: "webhooks", ar: "إدارة روابط الأحداث الصادرة", en: "Manage addresses for outgoing events" },
    ],
  },
] as const;
export type PlatformScope = (typeof PLATFORM_SCOPE_GROUPS)[number]["scopes"][number]["scope"];
export const PLATFORM_SCOPES = PLATFORM_SCOPE_GROUPS.flatMap((g) => g.scopes.map((x) => x.scope)) as PlatformScope[];

export const PLATFORM_EVENTS = [
  { key: "company.created", ar: "أُنشئت شركة", en: "Company created" },
  { key: "company.plan_changed", ar: "تغيّرت باقة شركة", en: "Package changed" },
  { key: "company.features_changed", ar: "تغيّرت مزايا شركة", en: "Features changed" },
  { key: "company.extras_changed", ar: "تغيّرت الأرقام أو المستخدمون الإضافيون", en: "Extra numbers or users changed" },
  { key: "company.service_changed", ar: "تغيّرت حالة شركة أو تواريخ اشتراكها", en: "Status or subscription dates changed" },
  { key: "company.suspended", ar: "أُوقفت شركة تلقائياً لانتهاء اشتراكها", en: "Suspended because the subscription ended" },
  { key: "company.paused", ar: "أُوقفت شركة مؤقتاً", en: "Company paused" },
  { key: "company.resumed", ar: "استُؤنفت خدمة شركة", en: "Company resumed" },
  { key: "company.stopped", ar: "أُوقفت شركة نهائياً", en: "Company stopped" },
  { key: "company.reactivated", ar: "أُعيد تفعيل شركة", en: "Company reactivated" },
  { key: "company.archived", ar: "نُقلت شركة إلى المحذوفات", en: "Company moved to the bin" },
  { key: "company.restored", ar: "استُعيدت شركة من المحذوفات", en: "Company restored" },
  { key: "company.purged", ar: "حُذفت شركة نهائياً", en: "Company deleted for good" },
  { key: "user.created", ar: "أُضيف مستخدم من المنصة", en: "User added from the platform" },
  { key: "user.assigned", ar: "أُضيف مستخدم إلى شركة أخرى", en: "User added to another company" },
  { key: "user.updated", ar: "عُدّلت بيانات مستخدم من المنصة", en: "User changed from the platform" },
  { key: "user.removed", ar: "أُزيل مستخدم من شركة من المنصة", en: "User removed from a company from the platform" },
  { key: "number.disconnected", ar: "انفصل رقم واتساب لإحدى الشركات", en: "A company's WhatsApp number disconnected" },
  { key: "number.connected", ar: "عاد رقم واتساب للاتصال", en: "A WhatsApp number reconnected" },
] as const;
export type PlatformEvent = (typeof PLATFORM_EVENTS)[number]["key"];

export type PParam = { name: string; type: string; required?: boolean } & T;
export type PEndpoint = { method: "GET" | "POST" | "PATCH" | "DELETE"; path: string; scope: PlatformScope | null; creates?: true; query?: PParam[]; body?: PParam[]; example?: string } & T;
export type PEndpointGroup = { key: string; endpoints: PEndpoint[] } & T;

const pg: PParam[] = [
  { name: "limit", type: "1–100", ar: "عدد النتائج (الافتراضي 25)", en: "Results per page (default 25)" },
  { name: "offset", type: "number", ar: "تخطّي هذا العدد", en: "Skip this many" },
];
const confirm: PParam = { name: "confirm", type: '"delete"', required: true, ar: "اكتب delete لتأكيد الحذف", en: 'Write "delete" to confirm' };
const seat: PParam[] = [
  { name: "role", type: "admin | agent", ar: "الدور في هذه الشركة", en: "Role in this company" },
  { name: "preset", type: "sales | customer_service | accounts | …", ar: "قالب صلاحيات جاهز للموظف", en: "A ready set of permissions for an employee" },
];

export const PLATFORM_ENDPOINTS: PEndpointGroup[] = [
  {
    key: "key", ar: "المفتاح", en: "The key",
    endpoints: [
      { method: "GET", path: "/me", scope: null, ar: "اسم المفتاح وصلاحياته وتاريخ انتهائه ومعرّف CRM المنصة", en: "The key's name, permissions and end date, and the platform CRM's id" },
      { method: "GET", path: "/openapi.json", scope: null, ar: "وصف OpenAPI 3.1 للاستيراد في Postman أو n8n أو Make (يأتي دون الغلاف data)", en: "OpenAPI 3.1 description to import into Postman, n8n or Make (returned without the data wrapper)" },
    ],
  },
  {
    key: "companies", ar: "الشركات والاشتراكات", en: "Companies and subscriptions",
    endpoints: [
      { method: "GET", path: "/companies", scope: "companies:read", ar: "قائمة الشركات مع باقتها وتواريخها واستخدامها", en: "Companies with their package, dates and usage", query: [{ name: "q", type: "string", ar: "بحث بالاسم أو الرابط المختصر", en: "Search by name or short link" }, { name: "status", type: "active | trial | paused | suspended | cancelled | archived", ar: "الحالة. المحذوفة تظهر فقط عند طلب archived", en: "Status. Companies in the bin show only for archived" }, { name: "plan", type: "basic | pro | full | partner", ar: "الباقة", en: "Package" }, { name: "ends_before", type: "YYYY-MM-DD", ar: "ينتهي اشتراكها أو تجربتها قبل هذا اليوم", en: "Subscription or trial ends before this day" }, ...pg] },
      { method: "GET", path: "/companies/{id}", scope: "companies:read", ar: "شركة واحدة بمزاياها وحدودها وسعر اشتراكها", en: "One company with features, limits and subscription price" },
      { method: "POST", path: "/companies", scope: "companies:write", creates: true, ar: "إنشاء شركة ومالكها. دون كلمة مرور تصله دعوة بالبريد", en: "Create a company and its owner. Without a password the owner gets an email invitation", body: [{ name: "country", type: "AE | OM | SA | QA | KW | BH | OTHER", ar: "دولة الشركة: تحدد العملة والتوقيت ومفتاح الهاتف. دونها تُطبق إعدادات الشركات الجديدة", en: "The company's country: sets its currency, time zone and phone code. Without it, the defaults for new companies apply" }, { name: "name", type: "string", required: true, ar: "اسم الشركة", en: "Company name" }, { name: "slug", type: "string", ar: "الرابط المختصر، بالأحرف الإنجليزية", en: "Short link, in English letters" }, { name: "owner", type: "object", required: true, ar: "بيانات المالك: name و email، و password اختياري", en: "The owner: name and email, and optionally password" }, { name: "plan", type: "basic | pro | full | partner", ar: "الباقة (الافتراضي من إعدادات المنصة)", en: "Package (default: from platform settings)" }, { name: "trial_days", type: "number", ar: "أيام التجربة؛ 0 بلا تجربة", en: "Trial days; 0 for none" }, { name: "subscription_ends_on", type: "YYYY-MM-DD", ar: "مدفوع حتى نهاية هذا اليوم (بلا تجربة)", en: "Paid until the end of this day (no trial)" }], example: '{"name":"Al Noor Trading","slug":"alnoor","owner":{"name":"Ahmed","email":"ahmed@example.com"},"plan":"pro","trial_days":14}' },
      { method: "PATCH", path: "/companies/{id}", scope: "companies:write", ar: "تغيير الحالة أو تواريخ الاشتراك أو الملاحظات، مثل تجديد بعد الدفع", en: "Change status, subscription dates or notes, such as a renewal after payment", body: [{ name: "status", type: "active | trial | suspended", ar: "الحالة", en: "Status" }, { name: "subscription_ends_on", type: "YYYY-MM-DD | null", ar: "مدفوع حتى نهاية هذا اليوم بتوقيت الإمارات", en: "Paid until the end of this day, UAE time" }, { name: "trial_ends_on", type: "YYYY-MM-DD | null", ar: "آخر يوم في التجربة", en: "Last day of the trial" }, { name: "notes", type: "string | null", ar: "ملاحظات داخلية", en: "Internal notes" }], example: '{"status":"active","subscription_ends_on":"2027-12-31"}' },
      { method: "POST", path: "/companies/{id}/plan", scope: "companies:write", ar: "تغيير الباقة: تأخذ الشركة مزاياها وحدودها", en: "Change the package: the company gets its features and limits", body: [{ name: "plan", type: "basic | pro | full | partner", required: true, ar: "الباقة", en: "Package" }] },
      { method: "PATCH", path: "/companies/{id}/features", scope: "companies:write", ar: "تشغيل مزايا أو إيقافها لشركة واحدة؛ الباقي لا يتغير", en: "Switch features on or off for one company; the rest stay", body: [{ name: "features", type: "object", required: true, ar: "اسم الميزة ثم true أو false", en: "Feature name, then true or false" }], example: '{"features":{"campaigns":true,"finance":false}}' },
      { method: "PATCH", path: "/companies/{id}/extras", scope: "companies:write", ar: "الأرقام والمستخدمون الإضافيون فوق الباقة", en: "Numbers and users bought on top of the package", body: [{ name: "extra_numbers", type: "number", ar: "العدد الكلي للأرقام الإضافية", en: "Total extra numbers" }, { name: "extra_users", type: "number", ar: "العدد الكلي للمستخدمين الإضافيين", en: "Total extra users" }] },
      { method: "POST", path: "/companies/{id}/pause", scope: "companies:lifecycle", ar: "إيقاف مؤقت", en: "Pause", body: [{ name: "resume_on", type: "YYYY-MM-DD", ar: "استئناف تلقائي في هذا اليوم", en: "Resume by itself on this day" }, { name: "extend", type: "boolean", ar: "تمديد الاشتراك بمدة الإيقاف (الافتراضي true)", en: "Extend the subscription by the pause (default true)" }] },
      { method: "POST", path: "/companies/{id}/resume", scope: "companies:lifecycle", ar: "إنهاء الإيقاف المؤقت", en: "End a pause" },
      { method: "POST", path: "/companies/{id}/stop", scope: "companies:lifecycle", ar: "إيقاف نهائي مع حفظ البيانات", en: "Full stop; data is kept" },
      { method: "POST", path: "/companies/{id}/reactivate", scope: "companies:lifecycle", ar: "إعادة تفعيل شركة متوقفة", en: "Reactivate a stopped or suspended company" },
      { method: "DELETE", path: "/companies/{id}", scope: "companies:delete", ar: "نقل الشركة إلى المحذوفات. تُحذف نهائياً بعد مدة الاحتفاظ", en: "Move the company to the bin. It is deleted for good after the keeping period", body: [confirm] },
      { method: "POST", path: "/companies/{id}/restore", scope: "companies:delete", ar: "استعادتها من المحذوفات", en: "Restore it from the bin" },
    ],
  },
  {
    key: "inside", ar: "داخل الشركة", en: "Inside a company",
    endpoints: [
      { method: "GET", path: "/companies/{id}/numbers", scope: "companies:read", ar: "أرقام واتساب وحالة اتصالها", en: "WhatsApp numbers and their connection" },
      { method: "GET", path: "/companies/{id}/settings", scope: "company_settings:read", ar: "إعدادات الشركة كلها (دون كلمات المرور)", en: "All the company's settings (without passwords)" },
      { method: "PATCH", path: "/companies/{id}/settings/{section}", scope: "company_settings:write", ar: "تعديل قسم: company أو region أو customers أو complaints أو rating أو campaigns. أرسل ما تريد تغييره فقط، بأسماء الحقول كما تظهر في القراءة", en: "Change a section: company, region, customers, complaints, rating or campaigns. Send only what changes, with the names you see when reading", body: [{ name: "…", type: "any", ar: "حقول القسم", en: "The section's fields" }], example: '{"currency":"OMR","timeZone":"Asia/Muscat"}' },
      { method: "GET", path: "/companies/{id}/api-keys", scope: "company_keys", ar: "مفاتيح API الخاصة بالشركة (دون المفتاح نفسه)", en: "The company's API keys (never the key itself)" },
      { method: "POST", path: "/companies/{id}/api-keys", scope: "company_keys", creates: true, ar: "إنشاء مفتاح للشركة، تستخدمه مع واجهة الشركة لإدارة عملائها وبطاقاتها ورسائلها وماليتها. يظهر المفتاح مرة واحدة، ويراه مدير الشركة في قائمته", en: "Create a key for the company, used with the company API to work with its customers, cards, messages and finance. The key is shown once, and the company's admin sees it in their list", body: [{ name: "name", type: "string", required: true, ar: "اسم المفتاح", en: "Key name" }, { name: "scopes", type: "string[]", required: true, ar: "صلاحيات واجهة الشركة، مثل contacts:read", en: "Company API permissions, such as contacts:read" }], example: '{"name":"Website","scopes":["contacts:read","contacts:write"]}' },
      { method: "DELETE", path: "/companies/{id}/api-keys/{key_id}", scope: "company_keys", ar: "إلغاء مفتاح", en: "Revoke a key" },
      { method: "GET", path: "/companies/{id}/imports", scope: "imports", ar: "عمليات الاستيراد وتقدمها ونتائجها", en: "Imports, their progress and results" },
      { method: "POST", path: "/companies/{id}/imports", scope: "imports", creates: true, ar: "بدء استيراد من GoHighLevel", en: "Start an import from GoHighLevel", body: [{ name: "location_id", type: "string", required: true, ar: "معرّف الموقع", en: "Location id" }, { name: "token", type: "string", required: true, ar: "مفتاح التكامل الخاص", en: "Private integration token" }, { name: "steps", type: "string[]", required: true, ar: "users و contacts و opportunities و messages", en: "users, contacts, opportunities, messages" }, { name: "location_name", type: "string", ar: "اسم الموقع", en: "Location name" }, { name: "since", type: "YYYY-MM-DD", ar: "المحادثات منذ هذا اليوم", en: "Messages since this day" }] },
    ],
  },
  {
    key: "users", ar: "المستخدمون", en: "Users",
    endpoints: [
      { method: "GET", path: "/users", scope: "users:read", ar: "كل المستخدمين وشركاتهم", en: "All users and their companies", query: [{ name: "q", type: "string", ar: "بحث بالاسم أو البريد أو الهاتف", en: "Search name, email or phone" }, { name: "company_id", type: "string", ar: "شركة", en: "A company" }, { name: "type", type: "platform | company | multi", ar: "النوع", en: "Kind" }, { name: "role", type: "admin | agent", ar: "الدور", en: "Role" }, { name: "status", type: "active | inactive | invited", ar: "الحالة", en: "State" }, { name: "page", type: "number", ar: "الصفحة؛ 50 مستخدماً في كل صفحة", en: "Page; 50 users each" }] },
      { method: "GET", path: "/users/{id}", scope: "users:read", ar: "مستخدم واحد وصلاحياته في كل شركة", en: "One user and their permissions in each company" },
      { method: "POST", path: "/users", scope: "users:write", creates: true, ar: "إضافة موظف إلى شركة أو أكثر. دون كلمة مرور تصله دعوة", en: "Add an employee to one or more companies. Without a password they are invited", body: [{ name: "name", type: "string", required: true, ar: "الاسم", en: "Name" }, { name: "email", type: "string", required: true, ar: "البريد", en: "Email" }, { name: "phone", type: "string", ar: "الهاتف", en: "Phone" }, { name: "password", type: "string", ar: "10 أحرف على الأقل", en: "At least 10 characters" }, { name: "companies", type: "object[]", required: true, ar: "لكل شركة: company_id و role و preset", en: "For each: company_id, role and preset" }], example: '{"name":"Mona","email":"mona@example.com","companies":[{"company_id":"…","role":"agent","preset":"sales"}]}' },
      { method: "PATCH", path: "/users/{id}", scope: "users:write", ar: "تعديل الاسم أو البريد أو الهاتف أو تعطيل الحساب، في كل شركاته", en: "Change name, email or phone, or switch the account off, in all their companies", body: [{ name: "name", type: "string", ar: "الاسم", en: "Name" }, { name: "email", type: "string", ar: "البريد (يحتاج أيضاً صلاحية users:access)", en: "Email (also needs users:access)" }, { name: "phone", type: "string | null", ar: "الهاتف", en: "Phone" }, { name: "active", type: "boolean", ar: "الحساب فعّال", en: "Account is on" }] },
      { method: "POST", path: "/users/{id}/companies", scope: "users:write", creates: true, ar: "إضافته إلى شركة أخرى", en: "Add them to another company", body: [{ name: "company_id", type: "string", required: true, ar: "الشركة", en: "Company" }, ...seat] },
      { method: "PATCH", path: "/users/{id}/companies/{company_id}", scope: "users:write", ar: "تعديل دوره وصلاحياته وأرقامه في شركة", en: "Change role, permissions and numbers in one company", body: [...seat, { name: "active", type: "boolean", ar: "فعّال في هذه الشركة", en: "Active in this company" }, { name: "permissions", type: "object", ar: "جدول الصلاحيات كاملاً: كل ميزة ومستواها hidden أو read أو write، بالشكل الذي تقرأه من GET. ما لا يُذكر يصبح مخفياً", en: "The whole permission table: each feature with its level (hidden, read, write), as you read it with GET. What is left out becomes hidden" }, { name: "number_ids", type: "string[]", ar: "أرقام واتساب التي يعمل عليها (تستبدل السابقة)", en: "WhatsApp numbers they work on (replaces the previous)" }, { name: "default_number_id", type: "string", ar: "رقم الإرسال الافتراضي", en: "Default sending number" }, { name: "max_discount_pct", type: "number", ar: "سقف خصمه دون موافقة مدير، من 0 إلى 100. null يعيده إلى سقف الشركة العام", en: "Highest discount without an admin's approval, 0 to 100. null returns to the company's general limit" }] },
      { method: "POST", path: "/users/{id}/companies/{company_id}/handover", scope: "users:write", ar: "نقل عمله في الشركة إلى زميل", en: "Hand their work in the company to a colleague", body: [{ name: "to_user_id", type: "string | null", ar: "الزميل، أو null لقائمة بلا مسؤول", en: "The colleague, or null for the unassigned queue" }, { name: "what", type: "string[]", ar: "contacts و cards و tasks و numbers (الافتراضي الكل)", en: "contacts, cards, tasks, numbers (default: all)" }] },
      { method: "DELETE", path: "/users/{id}/companies/{company_id}", scope: "users:delete", ar: "إزالته من شركة. إذا كانت الوحيدة يُحذف حسابه", en: "Remove them from a company. If it is their only one, the account is deleted", body: [confirm] },
      { method: "POST", path: "/users/{id}/password", scope: "users:access", ar: "تعيين كلمة مرور جديدة وتسجيل خروجه", en: "Set a new password and sign them out", body: [{ name: "password", type: "string", required: true, ar: "10 أحرف على الأقل", en: "At least 10 characters" }] },
      { method: "POST", path: "/users/{id}/send-link", scope: "users:access", ar: "إرسال الدعوة، أو رابط إعادة تعيين كلمة المرور", en: "Email the invitation, or a password reset link" },
      { method: "POST", path: "/users/{id}/sign-out", scope: "users:access", ar: "تسجيل خروجه من كل الأجهزة", en: "Sign them out of all devices" },
    ],
  },
  {
    key: "plans", ar: "الباقات", en: "Packages",
    endpoints: [
      { method: "GET", path: "/plans", scope: "plans:read", ar: "الباقات بمزاياها وحدودها وأسعارها، وأسماء كل المزايا", en: "Packages with features, limits and prices, and the names of all features" },
      { method: "PATCH", path: "/plans/{key}", scope: "plans:write", ar: "تعديل باقة؛ ما لا ترسله لا يتغير", en: "Change a package; what you leave out stays", body: [{ name: "name_ar", type: "string", ar: "الاسم بالعربية", en: "Arabic name" }, { name: "name_en", type: "string", ar: "الاسم بالإنجليزية", en: "English name" }, { name: "features", type: "string[]", ar: "قائمة المزايا كاملة", en: "The whole list of features" }, { name: "limits", type: "object", ar: "users و numbers و storageGb؛ null بلا حد", en: "users, numbers, storageGb; null for no limit" }, { name: "pricing", type: "object", ar: "currency و monthly و yearly و extraUser و extraNumber و offer", en: "currency, monthly, yearly, extraUser, extraNumber, offer" }, { name: "apply_to_current", type: "boolean", ar: "تطبيق تغيّر المزايا على المشتركين الحاليين (الافتراضي false)", en: "Apply feature changes to current subscribers (default false)" }], example: '{"pricing":{"monthly":299,"yearly":2990}}' },
    ],
  },
  {
    key: "platform", ar: "إعدادات المنصة وتقاريرها", en: "Platform settings and reports",
    endpoints: [
      { method: "GET", path: "/settings", scope: "settings:read", ar: "كل إعدادات المنصة", en: "All platform settings" },
      { method: "PATCH", path: "/settings/{section}", scope: "settings:write", ar: "تعديل قسم: general أو operator أو legal أو newCompany أو billing أو announcement أو rollout أو seo. أرسل ما يتغير فقط", en: "Change a section: general, operator, legal, newCompany, billing, announcement, rollout or seo. Send only what changes", body: [{ name: "…", type: "any", ar: "حقول القسم كما تظهر في القراءة", en: "The section's fields, as you read them" }], example: '{"active":true,"text":"صيانة الليلة 11 مساءً","tone":"warning"}' },
      { method: "GET", path: "/reports/overview", scope: "reports:read", ar: "إجماليات المنصة: الشركات حسب الحالة والباقة، والمستخدمون والأرقام والرسائل، والدخل الشهري المتوقع حسب العملة", en: "Platform totals: companies by status and package, users, numbers, messages, and expected monthly income by currency" },
      { method: "GET", path: "/reports/companies", scope: "reports:read", ar: "استخدام كل شركة", en: "Each company's usage" },
      { method: "GET", path: "/audit", scope: "audit:read", ar: "سجل المنصة، الأحدث أولاً (100 في كل مرة)", en: "The platform log, newest first (100 at a time)", query: [{ name: "before", type: "number", ar: "ما قبل هذا الرقم (id)، للصفحة التالية", en: "Before this id, for the next page" }] },
    ],
  },
  {
    key: "system", ar: "النظام", en: "System",
    endpoints: [
      { method: "GET", path: "/system", scope: "system:read", ar: "حالة قاعدة البيانات والبريد والنسخ الاحتياطي والأرقام المنفصلة", en: "Database, mail, backups and disconnected numbers" },
      { method: "GET", path: "/privacy", scope: "system:read", ar: "نتيجة آخر فحص خصوصية، ومن يقرأ محادثات غيره في كل شركة", en: "The last privacy check, and who reads other people's chats in each company" },
      { method: "POST", path: "/system/backup", scope: "system:write", ar: "طلب نسخة احتياطية الآن", en: "Request a backup now" },
      { method: "GET", path: "/demo", scope: "system:read", ar: "الحساب التجريبي ورابط الزائر", en: "The demo account and visitor link" },
      { method: "PATCH", path: "/demo", scope: "system:write", ar: "تشغيل رابط الزائر أو إيقافه أو تجديده", en: "Switch the visitor link on or off, or renew it", body: [{ name: "link_on", type: "boolean", required: true, ar: "الرابط يعمل", en: "Link is on" }, { name: "renew", type: "boolean", ar: "رابط جديد وإبطال السابق", en: "A new link; the old one stops" }] },
      { method: "POST", path: "/demo/reset", scope: "system:write", ar: "إعادة الحساب التجريبي إلى بياناته الأصلية", en: "Return the demo account to its original data" },
    ],
  },
  {
    key: "webhooks", ar: "روابط الأحداث", en: "Event addresses",
    endpoints: [
      { method: "GET", path: "/webhooks", scope: "webhooks", ar: "الروابط وآخر عمليات الإرسال، وأسماء الأحداث", en: "Addresses, their latest deliveries, and event names" },
      { method: "POST", path: "/webhooks", scope: "webhooks", creates: true, ar: "إضافة رابط. يُرجع مفتاح التوقيع مرة واحدة", en: "Add an address. Returns the signing secret once", body: [{ name: "url", type: "string", required: true, ar: "رابط https عام", en: "A public https address" }, { name: "events", type: "string[]", required: true, ar: "الأحداث", en: "Events" }, { name: "name", type: "string", ar: "الاسم", en: "Name" }], example: '{"url":"https://hooks.example.com/dt","events":["company.created","company.suspended"]}' },
      { method: "PATCH", path: "/webhooks/{id}", scope: "webhooks", ar: "تعديل رابط أو تشغيله أو إيقافه", en: "Change an address or switch it on or off", body: [{ name: "url", type: "string", ar: "الرابط", en: "Address" }, { name: "events", type: "string[]", ar: "الأحداث", en: "Events" }, { name: "name", type: "string", ar: "الاسم", en: "Name" }, { name: "active", type: "boolean", ar: "يعمل", en: "On" }] },
      { method: "POST", path: "/webhooks/{id}/test", scope: "webhooks", ar: "إرسال تجربة", en: "Send a test" },
      { method: "DELETE", path: "/webhooks/{id}", scope: "webhooks", ar: "حذف رابط", en: "Delete an address" },
    ],
  },
];
