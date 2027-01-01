/** The help center's articles. Every feature needs one (owner's rule, 2026-12-28; checked by tests/help.test.ts). */
export type Lang = "ar" | "en";
export type HelpCategory = "start" | "messages" | "customers" | "work" | "finance" | "grow" | "admin" | "connect" | "fix" | "platform";
export type ArticleText = {
  title: string;
  /** One line under the title and in lists. */
  summary: string;
  /** What people type when they look for this: other names, dialect, common mistakes. */
  keywords: string;
  /**
   * Plain text: "## heading", "- item", "1. step", "> note", "! warning", "![caption](picture)" from lib/help/pictures.ts, [text](help:slug) or [text](/page).
   * [[messages.key]] is a button or page name read from the program's own wording, so help always
   * says what the screen says; also [[action:key]], [[event:key]] and [[feature:key]].
   */
  body: string;
};
export type Article = {
  slug: string;
  category: HelpCategory;
  /** Permission/package features this article explains. */
  features?: string[];
  /** Pages it helps with: the "?" on such a page opens this article. The first one is linked as "open the page". */
  pages?: string[];
  /** Hidden from everyone but the platform's own team. */
  platform?: true;
  related?: string[];
  ar: ArticleText;
  en: ArticleText;
};
export const CATEGORIES: { key: HelpCategory; icon: string; ar: string; en: string }[] = [
  { key: "start", icon: "home", ar: "البداية", en: "Getting started" },
  { key: "messages", icon: "inbox", ar: "واتساب والرسائل", en: "WhatsApp and messages" },
  { key: "customers", icon: "contacts", ar: "العملاء", en: "Customers" },
  { key: "work", icon: "work", ar: "البطاقات والمهام والنماذج", en: "Cards, tasks and forms" },
  { key: "finance", icon: "finance", ar: "المالية", en: "Finance" },
  { key: "grow", icon: "automations", ar: "الحملات والأتمتة", en: "Campaigns and automation" },
  { key: "admin", icon: "settings", ar: "إدارة الشركة", en: "Running the company" },
  { key: "connect", icon: "forward", ar: "الربط مع أنظمة أخرى", en: "Connecting other systems" },
  { key: "fix", icon: "search", ar: "حل المشاكل", en: "Solving problems" },
  { key: "platform", icon: "shield", ar: "إدارة المنصة", en: "Running the platform" },
];
