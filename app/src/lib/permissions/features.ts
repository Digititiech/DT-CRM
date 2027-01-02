/**
 * Every feature of the app, for two matrices:
 *  - the company feature matrix (platform decides which features a company has)
 *  - the employee permission matrix (company admin sets hidden / read / write)
 *
 * RULE: a new feature must be added here, or it cannot be granted.
 */

export type Level = "hidden" | "read" | "write";
export const LEVELS: Level[] = ["hidden", "read", "write"];
const rank: Record<Level, number> = { hidden: 0, read: 1, write: 2 };

export type FeatureDef = {
  key: string;
  group: "communication" | "contacts" | "work" | "admin";
  labelAr: string;
  labelEn: string;
  /** Extra switches that write access alone does not grant (export, delete…). */
  extras?: { key: string; labelAr: string; labelEn: string }[];
  /** Features that only company admins may ever reach (no read/write grants). */
  adminOnly?: boolean;
  /** A part of another feature: switched per package or company only, never per employee. Needs its parent on. */
  partOf?: string;
};

export const FEATURES: FeatureDef[] = [
  { key: "inbox", group: "communication", labelAr: "الرسائل", labelEn: "Messages", extras: [
    { key: "start_chat", labelAr: "بدء محادثة مع عميل لم يراسل الشركة", labelEn: "Start a chat with a customer who hasn't written" },
    { key: "attachments", labelAr: "إرسال مرفقات", labelEn: "Send attachments" },
    { key: "forward", labelAr: "إعادة توجيه", labelEn: "Forward" },
    { key: "delete_messages", labelAr: "حذف رسائل من المحادثة", labelEn: "Delete messages from a chat" },
    { key: "all_chats", labelAr: "كل محادثات أرقامه والرد عليها (خدمة العملاء)", labelEn: "All chats on their numbers, and reply (customer service)" },
  ] },
  { key: "team_inbox", group: "communication", labelAr: "صندوق الفريق", labelEn: "Team inbox" },
  { key: "scheduled", group: "communication", labelAr: "الرسائل المجدولة", labelEn: "Scheduled messages" },
  { key: "notes", group: "communication", labelAr: "الملاحظات الداخلية والإشارة @", labelEn: "Internal notes & @mentions" },
  { key: "templates", group: "communication", labelAr: "قوالب الرسائل", labelEn: "Message templates", extras: [
    { key: "manage", labelAr: "إدارة القوالب", labelEn: "Manage templates" },
  ] },
  { key: "campaigns", group: "communication", labelAr: "الحملات الترويجية", labelEn: "Campaigns" },
  { key: "contacts", group: "contacts", labelAr: "العملاء", labelEn: "Contacts", extras: [
    { key: "see_all", labelAr: "يرى كل العملاء", labelEn: "Sees all contacts" },
    { key: "export", labelAr: "تصدير", labelEn: "Export" },
    { key: "delete", labelAr: "حذف أو دمج", labelEn: "Delete or merge" },
    { key: "import", labelAr: "استيراد", labelEn: "Import" },
  ] },
  { key: "assignment", group: "contacts", labelAr: "تعيين المسؤول والمتابعين", labelEn: "Owner & followers" },
  { key: "tags", group: "contacts", labelAr: "الوسوم والقوائم الذكية", labelEn: "Tags & smart lists" },
  { key: "tasks", group: "work", labelAr: "المهام", labelEn: "Tasks", extras: [
    { key: "team", labelAr: "مهام الفريق", labelEn: "Team tasks" },
  ] },
  { key: "work", group: "work", labelAr: "سير العمل والبطاقات", labelEn: "Workflows & cards", extras: [
    { key: "close", labelAr: "إغلاق البطاقات", labelEn: "Close cards" },
    { key: "reassign", labelAr: "إعادة التعيين", labelEn: "Reassign" },
    { key: "export", labelAr: "تصدير البطاقات", labelEn: "Export cards" },
  ] },
  { key: "amounts", group: "work", labelAr: "المبالغ والاسترجاع", labelEn: "Amounts & refunds", extras: [
    { key: "approve_refund", labelAr: "اعتماد الاسترجاع", labelEn: "Approve refunds" },
  ] },
  { key: "finance", group: "work", labelAr: "المالية: عروض الأسعار والفواتير والدفعات", labelEn: "Finance: quotes, invoices & payments", extras: [
    { key: "expenses", labelAr: "المصروفات", labelEn: "Expenses" },
    { key: "reports", labelAr: "التقارير المالية", labelEn: "Financial reports" },
    { key: "void", labelAr: "إلغاء الفواتير والدفعات", labelEn: "Void invoices & payments" },
    { key: "approve_discount", labelAr: "الموافقة على خصم أعلى من السقف", labelEn: "Approve discounts above the cap" },
  ] },
  { key: "forms", group: "work", labelAr: "النماذج", labelEn: "Forms", extras: [
    { key: "build", labelAr: "إنشاء وتعديل النماذج", labelEn: "Build forms" },
  ] },
  { key: "reports", group: "admin", labelAr: "التقارير", labelEn: "Reports", extras: [
    { key: "export", labelAr: "تصدير التقارير", labelEn: "Export reports" },
  ] },
  { key: "automations", group: "admin", labelAr: "الأتمتة البسيطة (قواعد)", labelEn: "Simple automation (rules)" },
  { key: "flows", group: "admin", labelAr: "الأتمتة المتقدمة (المسارات)", labelEn: "Advanced automation (flows)", extras: [
    { key: "publish", labelAr: "نشر المسارات وتشغيلها وإيقافها", labelEn: "Publish and switch flows on or off" },
    { key: "runs", labelAr: "سجل التشغيل", labelEn: "Run log" },
    { key: "run", labelAr: "بدء مسار يدوياً وإيقاف التشغيل وإعادته", labelEn: "Start flows by hand, stop and retry runs" },
  ] },
  { key: "flows_time", partOf: "flows", group: "admin", labelAr: "البدء في موعد أو حول تاريخ", labelEn: "Start at a time or around a date" },
  { key: "flows_branches", partOf: "flows", group: "admin", labelAr: "الفروع حسب الشروط (إذا / وإلا)", labelEn: "Branches by conditions (if / else)" },
  { key: "flows_finance", partOf: "flows", group: "admin", labelAr: "الفوترة الآلية (عروض وفواتير ودفعات)", labelEn: "Automatic billing (quotes, invoices, payments)" },
  { key: "flows_api", partOf: "flows", group: "admin", labelAr: "إدارة المسارات وتشغيلها عبر الـAPI", labelEn: "Manage and start flows through the API" },
  { key: "numbers", group: "admin", labelAr: "أرقام الواتساب", labelEn: "WhatsApp numbers" },
  { key: "meta", group: "admin", labelAr: "تكامل Meta (إنستغرام وماسنجر وواتساب Meta الرسمي)", labelEn: "Meta integration (Instagram, Messenger, official WhatsApp)" },
  { key: "users", group: "admin", labelAr: "الموظفون والصلاحيات", labelEn: "Staff & permissions" },
  { key: "company", group: "admin", labelAr: "بيانات الشركة", labelEn: "Company settings" },
  { key: "pipelines_setup", group: "admin", labelAr: "إعداد سير العمل والحقول", labelEn: "Workflow & fields setup" },
  { key: "api", group: "admin", labelAr: "API و Webhooks", labelEn: "API & webhooks" },
  { key: "audit", group: "admin", labelAr: "سجل التدقيق والأمان", labelEn: "Audit log & security" },
];

export const FEATURE_KEYS = FEATURES.map((f) => f.key);
/** What an employee's matrix lists: whole features, not the parts a package is made of. */
export const EMPLOYEE_FEATURES = FEATURES.filter((f) => !f.partOf);
const byKey = new Map(FEATURES.map((f) => [f.key, f]));

/** Stored on user.permissions: { [feature]: { level, extras: { [extra]: true } } } */
export type Permissions = Record<string, { level: Level; extras?: Record<string, boolean> }>;
/** Stored on company.features: { [feature]: false } turns a feature off. Missing = on. */
export type CompanyFeatures = Record<string, boolean>;

export type Subject = {
  role: "admin" | "manager" | "agent";
  platformRole?: string | null;
  permissions: Permissions;
};

/** Built-in starting points; an admin applies one and then adjusts. */
export const PRESETS: Record<string, Permissions> = {
  sales: {
    inbox: { level: "write", extras: { start_chat: true, attachments: true, forward: true } },
    scheduled: { level: "write" }, notes: { level: "write" }, templates: { level: "read" },
    contacts: { level: "write" }, tags: { level: "write" }, tasks: { level: "write" },
    work: { level: "write", extras: { close: true } }, amounts: { level: "write" }, forms: { level: "read" },
    finance: { level: "write" },
  },
  customer_service: {
    inbox: { level: "write", extras: { start_chat: true, attachments: true, forward: true, all_chats: true } }, team_inbox: { level: "write" },
    notes: { level: "write" }, templates: { level: "read" }, contacts: { level: "read" },
    tasks: { level: "write" }, work: { level: "write" }, forms: { level: "read" },
  },
  accounts: {
    inbox: { level: "read" }, notes: { level: "write" }, templates: { level: "read" },
    contacts: { level: "read", extras: { see_all: true } }, tasks: { level: "write" },
    work: { level: "read" }, amounts: { level: "write", extras: { approve_refund: true } },
    forms: { level: "read" }, reports: { level: "read", extras: { export: true } },
    finance: { level: "write", extras: { expenses: true, reports: true, void: true } },
  },
};

/** Starting points for the platform's own CRM team (shown only there). */
export const HOUSE_PRESETS: Record<string, Permissions> = {
  // Finds and closes new subscribers: prospects, chats, campaigns to leads; sees own customers.
  platform_sales: {
    inbox: { level: "write", extras: { start_chat: true, attachments: true, forward: true } }, scheduled: { level: "write" }, notes: { level: "write" },
    templates: { level: "read" }, contacts: { level: "write" }, tags: { level: "write" }, tasks: { level: "write" },
    work: { level: "write", extras: { close: true } }, amounts: { level: "write" }, forms: { level: "read" }, campaigns: { level: "write" },
  },
  // Onboarding and support for every subscriber: sees all customers, works the support and onboarding boards.
  platform_success: {
    inbox: { level: "write", extras: { start_chat: true, attachments: true } }, team_inbox: { level: "write" }, notes: { level: "write" }, templates: { level: "read" },
    contacts: { level: "write", extras: { see_all: true } }, tags: { level: "write" }, tasks: { level: "write" }, work: { level: "write", extras: { close: true } }, forms: { level: "read" },
  },
  // Renewals and payments: all subscribers, amounts, reports and export; no campaigns.
  platform_finance: {
    inbox: { level: "read" }, notes: { level: "write" }, templates: { level: "read" }, contacts: { level: "read", extras: { see_all: true, export: true } },
    tasks: { level: "write" }, work: { level: "write", extras: { close: true } }, amounts: { level: "write" }, reports: { level: "read", extras: { export: true } },
    finance: { level: "write", extras: { expenses: true, reports: true, void: true } },
  },
};

/** An employee whose matrix was never set starts from the Sales preset. */
export const DEFAULT_PRESET = "sales";
const permsOf = (subject: Subject): Permissions =>
  subject.permissions && Object.keys(subject.permissions).length ? subject.permissions : PRESETS[DEFAULT_PRESET];

/** A company admin's own saved matrix; none saved = no limits (never the employees' default preset). */
const adminPerms = (subject: Subject): Permissions => subject.permissions ?? {};

export function companyHas(features: CompanyFeatures, key: string) {
  const def = byKey.get(key);
  if (!def || features[key] === false) return false;
  return !def.partOf || features[def.partOf] !== false;
}

/**
 * Effective level of a feature for a user in a company. Company admins have
 * write on everything the company has; managers too, except staff & company
 * settings; everyone else gets exactly what was granted.
 */
export function levelOf(subject: Subject, company: CompanyFeatures, key: string): Level {
  const def = byKey.get(key);
  if (!def || !companyHas(company, key)) return "hidden";
  if (subject.platformRole === "admin") return "write";
  if (subject.role === "admin") {
    // A company admin has everything unless their own matrix limits it (owner, 2026-12-27).
    // Staff & permissions always stays, so a company is never locked out of its own settings.
    if (key === "users") return "write";
    const p = adminPerms(subject)[key];
    return p && rank[p.level] !== undefined ? p.level : "write";
  }
  if (subject.role === "manager") return key === "users" || key === "company" || key === "api" ? "read" : "write";
  const p = permsOf(subject)[key];
  return p && rank[p.level] !== undefined ? p.level : "hidden";
}

export function can(subject: Subject, company: CompanyFeatures, key: string, need: Exclude<Level, "hidden"> = "read") {
  return rank[levelOf(subject, company, key)] >= rank[need];
}

/** An extra switch (export, delete…). Needs at least read on the feature. */
export function hasExtra(subject: Subject, company: CompanyFeatures, key: string, extra: string) {
  if (!can(subject, company, key, "read")) return false;
  if (subject.platformRole === "admin") return true;
  if (subject.role === "admin") {
    const p = adminPerms(subject)[key];
    return !p || key === "users" || p.extras?.[extra] === true;
  }
  if (subject.role === "manager") return true;
  return permsOf(subject)[key]?.extras?.[extra] === true;
}

/** Cleans a matrix posted by an admin: unknown features and extras are dropped. */
export function sanitizePermissions(input: unknown): Permissions {
  const out: Permissions = {};
  if (!input || typeof input !== "object") return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    const def = byKey.get(k);
    if (!def || !v || typeof v !== "object") continue;
    const level = (v as { level?: unknown }).level;
    if (level !== "hidden" && level !== "read" && level !== "write") continue;
    const extras: Record<string, boolean> = {};
    const raw = (v as { extras?: unknown }).extras;
    if (raw && typeof raw === "object")
      for (const e of def.extras ?? []) if ((raw as Record<string, unknown>)[e.key] === true) extras[e.key] = true;
    out[k] = Object.keys(extras).length ? { level, extras } : { level };
  }
  return out;
}

export function sanitizeCompanyFeatures(input: unknown): CompanyFeatures {
  const out: CompanyFeatures = {};
  if (!input || typeof input !== "object") return out;
  for (const k of FEATURE_KEYS) if ((input as Record<string, unknown>)[k] === false) out[k] = false;
  return out;
}
