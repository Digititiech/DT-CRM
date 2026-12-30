/**
 * The integrations catalog shown on Settings → Integrations. No imports: client components use it.
 * status: "live" works today; "builtin" is part of the app and configured elsewhere (href);
 * "soon" is planned: companies can ask for it, and the platform sees how many did.
 * New integrations are added here; the page, the platform's demand view and the requests follow.
 */
import { EVENT_KEYS, type EventKey } from "@/lib/flows/registry";

export type IntegrationStatus = "live" | "builtin" | "soon";
export type IntegrationCategory = "messaging" | "automation" | "google" | "ai" | "accounting" | "crm" | "payments";

export type Integration = {
  key: string;
  category: IntegrationCategory;
  status: IntegrationStatus;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  /** Short mark drawn on the card (no third-party logos are bundled). */
  mark: string;
  color: string;
  /** Where a built-in or live integration is set up. */
  href?: string;
};

export const CATEGORIES: { key: IntegrationCategory; ar: string; en: string }[] = [
  { key: "messaging", ar: "المراسلة", en: "Messaging" },
  { key: "automation", ar: "الربط والأتمتة", en: "Connect & automate" },
  { key: "google", ar: "Google Workspace", en: "Google Workspace" },
  { key: "ai", ar: "الذكاء الاصطناعي", en: "AI" },
  { key: "accounting", ar: "المحاسبة والفوترة", en: "Accounting & invoicing" },
  { key: "crm", ar: "أنظمة CRM وERP", en: "CRM & ERP" },
  { key: "payments", ar: "الدفع", en: "Payments" },
];

export const INTEGRATIONS: Integration[] = [
  { key: "whatsapp_qr", category: "messaging", status: "builtin", nameAr: "واتساب (رمز QR)", nameEn: "WhatsApp (QR)", descAr: "ربط أرقامك الحالية برمز QR، وهو المستخدم الآن.", descEn: "Link your current numbers by QR code; this is what you use today.", mark: "WA", color: "#25D366", href: "/settings/numbers" },
  { key: "meta", category: "messaging", status: "builtin", href: "/settings/integrations/meta", nameAr: "إنستغرام وماسنجر (Meta)", nameEn: "Instagram and Messenger (Meta)", descAr: "اربط صفحة فيسبوك وحساب إنستغرام الاحترافي بتسجيل دخول Meta الرسمي.", descEn: "Link your Facebook page and professional Instagram account with Meta's official sign-in.", mark: "M", color: "#0866FF" },
  { key: "whatsapp_cloud", category: "messaging", status: "soon", nameAr: "واتساب الرسمي (Meta Cloud API)", nameEn: "Official WhatsApp (Meta Cloud API)", descAr: "الربط الرسمي من Meta: قوالب معتمدة، ولا خطر حظر الرقم بسبب الربط.", descEn: "Meta's official channel: approved templates and no ban risk from the link itself.", mark: "WA", color: "#128C7E" },
  { key: "email", category: "messaging", status: "builtin", nameAr: "البريد الإلكتروني", nameEn: "Email", descAr: "خادم بريد الشركة (Gmail أو SMTP) للدعوات والتنبيهات.", descEn: "The company's mail server (Gmail or SMTP) for invites and alerts.", mark: "@", color: "#64748b", href: "/settings#mail" },

  { key: "webhooks", category: "automation", status: "live", nameAr: "Webhooks الصادرة", nameEn: "Outgoing webhooks", descAr: "يرسل كل حدث (عميل جديد، رسالة، بطاقة، نموذج) فوراً إلى أي رابط تختاره، موقّعاً.", descEn: "Sends each event (new customer, message, card, form) to any URL you choose, signed.", mark: "{}", color: "#0f766e", href: "/settings/integrations/webhooks" },
  { key: "api", category: "automation", status: "live", nameAr: "واجهة API", nameEn: "REST API", descAr: "مفاتيح API لإضافة العملاء والبطاقات وقراءتها وإرسال الرسائل من أنظمتك.", descEn: "API keys to add and read customers and cards, and send messages, from your systems.", mark: "API", color: "#1d4ed8", href: "/settings/integrations/api" },
  { key: "zapier", category: "automation", status: "live", nameAr: "Zapier و Make و n8n", nameEn: "Zapier, Make and n8n", descAr: "اربط آلاف التطبيقات الآن عبر Webhooks وواجهة API، بدون برمجة.", descEn: "Connect thousands of apps today through webhooks and the API, without code.", mark: "⚡", color: "#ff4f00", href: "/settings/integrations/webhooks" },

  { key: "google_sheets", category: "google", status: "soon", nameAr: "Google Sheets", nameEn: "Google Sheets", descAr: "مزامنة العملاء والبطاقات مع جدول تلقائياً.", descEn: "Keep customers and cards in a sheet automatically.", mark: "GS", color: "#0f9d58" },
  { key: "google_calendar", category: "google", status: "soon", nameAr: "Google Calendar", nameEn: "Google Calendar", descAr: "المواعيد والمهام في تقويم الموظف.", descEn: "Appointments and tasks in each employee's calendar.", mark: "GC", color: "#4285f4" },
  { key: "gmail", category: "google", status: "soon", nameAr: "Gmail", nameEn: "Gmail", descAr: "رسائل البريد مع العميل في سجله بجانب واتساب.", descEn: "Customer emails in their history beside WhatsApp.", mark: "GM", color: "#ea4335" },
  { key: "google_drive", category: "google", status: "soon", nameAr: "Google Drive", nameEn: "Google Drive", descAr: "حفظ مرفقات العملاء والمستندات في Drive.", descEn: "Save customer attachments and documents to Drive.", mark: "GD", color: "#fbbc04" },

  { key: "claude", category: "ai", status: "soon", nameAr: "Claude", nameEn: "Claude", descAr: "اقتراح الردود، وتلخيص المحادثات، وتعبئة البطاقات من الرسائل.", descEn: "Reply suggestions, chat summaries, and cards filled from messages.", mark: "AI", color: "#d97757" },

  { key: "einvoice_uae", category: "accounting", status: "soon", nameAr: "الفوترة الإلكترونية — الإمارات", nameEn: "E-invoicing — UAE", descAr: "إرسال الفواتير عبر مزوّد خدمة معتمد من وزارة المالية.", descEn: "Invoices sent through a Ministry of Finance accredited provider.", mark: "AE", color: "#00732f" },
  { key: "einvoice_oman", category: "accounting", status: "soon", nameAr: "الفوترة الإلكترونية — عُمان (فوترة)", nameEn: "E-invoicing — Oman (Fawtara)", descAr: "إرسال الفواتير إلى منظومة فوترة عبر مزوّد معتمد.", descEn: "Invoices sent to Fawtara through an accredited provider.", mark: "OM", color: "#c8102e" },
  { key: "zoho_books", category: "accounting", status: "soon", nameAr: "Zoho Books", nameEn: "Zoho Books", descAr: "ترحيل الفواتير والدفعات إلى Zoho Books.", descEn: "Invoices and payments posted to Zoho Books.", mark: "ZB", color: "#e42527" },
  { key: "quickbooks", category: "accounting", status: "soon", nameAr: "QuickBooks", nameEn: "QuickBooks", descAr: "ترحيل الفواتير والعملاء إلى QuickBooks.", descEn: "Invoices and customers posted to QuickBooks.", mark: "QB", color: "#2ca01c" },
  { key: "xero", category: "accounting", status: "soon", nameAr: "Xero", nameEn: "Xero", descAr: "ترحيل الفواتير والدفعات إلى Xero.", descEn: "Invoices and payments posted to Xero.", mark: "X", color: "#13b5ea" },

  { key: "odoo", category: "crm", status: "soon", nameAr: "Odoo", nameEn: "Odoo", descAr: "مزامنة العملاء والفرص والفواتير مع Odoo.", descEn: "Customers, opportunities and invoices in sync with Odoo.", mark: "O", color: "#714b67" },
  { key: "monday", category: "crm", status: "soon", nameAr: "monday.com", nameEn: "monday.com", descAr: "البطاقات كعناصر في لوحات monday.", descEn: "Cards as items on monday boards.", mark: "M", color: "#ff3d57" },
  { key: "hubspot", category: "crm", status: "soon", nameAr: "HubSpot", nameEn: "HubSpot", descAr: "مزامنة العملاء والصفقات مع HubSpot.", descEn: "Customers and deals in sync with HubSpot.", mark: "HS", color: "#ff7a59" },
  { key: "salesforce", category: "crm", status: "soon", nameAr: "Salesforce", nameEn: "Salesforce", descAr: "مزامنة العملاء والفرص مع Salesforce.", descEn: "Customers and opportunities in sync with Salesforce.", mark: "SF", color: "#00a1e0" },

  { key: "thawani", category: "payments", status: "soon", nameAr: "ثواني", nameEn: "Thawani", descAr: "روابط دفع للفواتير بالريال العماني.", descEn: "Payment links for invoices in Omani rials.", mark: "ث", color: "#1a73e8" },
  { key: "stripe", category: "payments", status: "soon", nameAr: "Stripe", nameEn: "Stripe", descAr: "روابط دفع بالبطاقة لعروض الأسعار والفواتير.", descEn: "Card payment links for quotes and invoices.", mark: "S", color: "#635bff" },
];

export const integrationByKey = (k: string) => INTEGRATIONS.find((i) => i.key === k);

/** The events a webhook can listen to (the same events automations use). */
export const WEBHOOK_EVENTS = EVENT_KEYS;
export type WebhookEvent = EventKey;

// The API's permissions live with the endpoint reference (one source for docs, keys and checks).
export { API_SCOPES, type ApiScope } from "./reference";
