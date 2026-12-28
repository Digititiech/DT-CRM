import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";

/**
 * Platform-wide settings the platform admin edits in Platform → Settings.
 * Stored as one JSON row (platform_setting "config"); every section falls back to its defaults.
 */
const general = z.object({
  name: z.string().trim().min(1).max(60),
  supportEmail: z.union([z.literal(""), z.string().trim().email().max(120)]),
  supportPhone: z.string().trim().max(30),
  website: z.union([z.literal(""), z.string().trim().url().max(200)]),
});
const newCompany = z.object({
  plan: z.enum(["basic", "pro", "full"]),
  trialDays: z.number().int().min(0).max(90),
  timeZone: z.string().trim().min(1).max(60),
  currency: z.string().trim().length(3).toUpperCase(),
  defaultLocale: z.enum(["ar", "en"]),
  archiveDays: z.number().int().min(7).max(3650),
  campaignBatch: z.number().int().min(1).max(200),
  campaignWaitMin: z.number().int().min(1).max(240),
  campaignWaitMax: z.number().int().min(1).max(240),
  campaignDailyCap: z.number().int().min(1).max(5000),
});
const billing = z.object({
  graceDays: z.number().int().min(0).max(60),
  renewNoticeDays: z.number().int().min(1).max(60),
});
const retention = z.object({
  companyPurgeHours: z.number().int().min(1).max(24 * 30),
});
const announcement = z.object({
  active: z.boolean(),
  text: z.string().trim().max(400),
  tone: z.enum(["info", "warning", "critical"]),
  audience: z.enum(["all", "admins"]),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/).nullable(),
});

const brand = z.object({ logo: z.string().max(200).nullable() });
const operator = z.object({
  legalNameAr: z.string().trim().max(160),
  legalNameEn: z.string().trim().max(160),
  licenseNo: z.string().trim().max(60),
  trn: z.string().trim().max(30),
  country: z.string().trim().max(60),
  address: z.string().trim().max(300),
  email: z.union([z.literal(""), z.string().trim().email().max(120)]),
  phone: z.string().trim().max(30),
});
const doc = z.string().max(60_000);
const legal = z.object({
  privacyAr: doc,
  privacyEn: doc,
  termsAr: doc,
  termsEn: doc,
  privacyUpdated: z.string().nullable(),
  termsUpdated: z.string().nullable(),
});

/** Where a new feature is open: only the platform's own CRM, or every company whose package has it. */
const rollout = z.object({ flows: z.enum(["house", "plans"]) });

/** What search engines show and check. Empty words = the ready ones (messages seo.*). */
const verification = z
  .string()
  .trim()
  // The whole tag may be pasted: only its code is kept.
  .transform((v) => /content\s*=\s*["']([^"']+)["']/i.exec(v)?.[1] ?? v)
  .pipe(z.string().max(120).regex(/^[\w=.:-]*$/));
const seo = z.object({ index: z.boolean(), titleAr: z.string().trim().max(90), titleEn: z.string().trim().max(90), descAr: z.string().trim().max(300), descEn: z.string().trim().max(300), google: verification, bing: verification });

export const CONFIG_SCHEMA = { rollout, general, seo, brand, operator, legal, newCompany, billing, retention, announcement } as const;
export type ConfigSection = keyof typeof CONFIG_SCHEMA;
export const CONFIG_SECTIONS = Object.keys(CONFIG_SCHEMA) as ConfigSection[];
export type PlatformConfig = { [K in ConfigSection]: z.infer<(typeof CONFIG_SCHEMA)[K]> };

export const DEFAULT_CONFIG: PlatformConfig = {
  rollout: { flows: "plans" },
  general: { name: "DT-CRM", supportEmail: "", supportPhone: "", website: "" },
  seo: { index: true, titleAr: "", titleEn: "", descAr: "", descEn: "", google: "", bing: "" },
  brand: { logo: null },
  operator: { legalNameAr: "", legalNameEn: "", licenseNo: "", trn: "", country: "", address: "", email: "", phone: "" },
  legal: { privacyAr: "", privacyEn: "", termsAr: "", termsEn: "", privacyUpdated: null, termsUpdated: null },
  newCompany: { plan: "pro", trialDays: 14, timeZone: "Asia/Dubai", currency: "AED", defaultLocale: "ar", archiveDays: 90, campaignBatch: 10, campaignWaitMin: 5, campaignWaitMax: 10, campaignDailyCap: 200 },
  billing: { graceDays: 7, renewNoticeDays: 14 },
  retention: { companyPurgeHours: 48 },
  announcement: { active: false, text: "", tone: "info", audience: "all", until: null },
};

const KEY = "config";

export async function getPlatformConfig(db: Db = getDb()): Promise<PlatformConfig & { updatedAt: Date | null }> {
  const [row] = await db.select().from(s.platformSetting).where(eq(s.platformSetting.key, KEY));
  const saved = (row?.value ?? {}) as Partial<Record<ConfigSection, Record<string, unknown>>>;
  const out = Object.fromEntries(CONFIG_SECTIONS.map((k) => [k, { ...DEFAULT_CONFIG[k], ...(saved[k] ?? {}) }])) as PlatformConfig;
  return { ...out, updatedAt: row?.updatedAt ?? null };
}

/** Saves one section after checking it. Platform admin only. */
export async function savePlatformSection<K extends ConfigSection>(by: { platformRole?: string | null }, section: K, raw: unknown, db: Db = getDb()) {
  if (by.platformRole !== "admin") throw new Error("forbidden");
  if (!CONFIG_SECTIONS.includes(section)) throw new Error("unknown section");
  const parsed = CONFIG_SCHEMA[section].safeParse(raw);
  if (!parsed.success) throw new Error(parsed.error.issues[0]?.path.join(".") || "invalid value");
  const v = parsed.data as PlatformConfig[K];
  if (section === "newCompany") {
    const n = v as PlatformConfig["newCompany"];
    if (n.campaignWaitMax < n.campaignWaitMin) n.campaignWaitMax = n.campaignWaitMin;
    try {
      new Intl.DateTimeFormat("en", { timeZone: n.timeZone });
    } catch {
      throw new Error("timeZone");
    }
  }
  const cur0 = await getPlatformConfig(db);
  if (section === "legal") {
    // The "last updated" date moves only when the text of that page changes.
    const l = v as PlatformConfig["legal"];
    const today = new Date().toISOString().slice(0, 10);
    if (l.privacyAr !== cur0.legal.privacyAr || l.privacyEn !== cur0.legal.privacyEn) l.privacyUpdated = today;
    else l.privacyUpdated = cur0.legal.privacyUpdated;
    if (l.termsAr !== cur0.legal.termsAr || l.termsEn !== cur0.legal.termsEn) l.termsUpdated = today;
    else l.termsUpdated = cur0.legal.termsUpdated;
  }
  if (section === "announcement" && (v as PlatformConfig["announcement"]).active && !(v as PlatformConfig["announcement"]).text) throw new Error("text");
  const value = Object.fromEntries(CONFIG_SECTIONS.map((k) => [k, k === section ? v : cur0[k]]));
  await db.insert(s.platformSetting).values({ key: KEY, value }).onConflictDoUpdate({ target: s.platformSetting.key, set: { value, updatedAt: new Date() } });
  return v;
}

/** The notice every company's app shows, or null when off, empty, expired or not for this role. */
export function activeAnnouncement(a: PlatformConfig["announcement"], role: string | null | undefined, now = new Date()) {
  if (!a.active || !a.text) return null;
  if (a.until && new Date(`${a.until}:00+04:00`) <= now) return null; // times are entered in UAE time
  if (a.audience === "admins" && role !== "admin") return null;
  return { text: a.text, tone: a.tone };
}
