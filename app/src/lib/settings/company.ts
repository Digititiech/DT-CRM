import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withActor, type Actor, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { DATE_FORMATS, DEFAULT_DATE_FORMAT } from "@/lib/dates";
import { COUNTRY, COUNTRY_CODES, countryOfCurrency, type CountryCode } from "./country";
import { seal } from "@/lib/crypto/seal";
import { DEFAULT_ASSIGNEE_KEY, COMPLAINT_WATCHERS_KEY, DUPLICATE_RULE_KEY, ROUTING_BY_NUMBER_KEY, ROUTING_FOLLOW_KEY } from "./keys";

/**
 * Every company-wide value the office changes without a developer.
 * One row per section in `setting` (key `settings.<section>`); a few older
 * keys are still read and written alongside so existing code keeps working.
 */
export const SECTIONS = ["company", "region", "customers", "complaints", "rating", "campaigns", "mail"] as const;
export type Section = (typeof SECTIONS)[number];
export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Day = (typeof DAYS)[number];

export class SettingsError extends Error {
  constructor(
    public field: string | null,
    message: string,
  ) {
    super(message);
  }
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const hoursDay = z.object({ open: z.boolean(), from: time, to: time }).refine((d) => !d.open || d.from < d.to, "closing time must be after opening");
const people = z.array(z.string().min(1)).max(50);
const https = z.string().trim().refine((v) => v === "" || /^https:\/\/\S+$/.test(v), "must start with https://");

const schemas = {
  company: z.object({
    legalNameAr: z.string().trim().max(200),
    legalNameEn: z.string().trim().max(200),
    licenseNo: z.string().trim().max(60),
    // 15 digits in most of the Gulf, OM and 10 digits in Oman.
    trn: z.string().trim().regex(/^(\d{15}|OM\d{10})?$/, "15 digits"),
    address: z.string().trim().max(500),
    phone: z.string().trim().max(30),
    email: z.string().trim().refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "invalid email"),
    website: https,
    logo: z.string().max(200).nullable(),
  }),
  region: z.object({
    /** Sets the currency, time zone, phone code and tax rules offered; left out = read from the currency. */
    country: z.enum(COUNTRY_CODES).optional(),
    timeZone: z.string().refine((v) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }, "unknown time zone"),
    currency: z.enum(["AED", "OMR", "SAR", "QAR", "KWD", "BHD", "USD"]),
    defaultLocale: z.enum(["ar", "en"]),
    workingHours: z.object(Object.fromEntries(DAYS.map((d) => [d, hoursDay])) as Record<Day, typeof hoursDay>),
    /** Automated messages (automations, API, finance links) wait for working hours; off = sent any time. */
    sendInHoursOnly: z.boolean().default(true),
    /** How dates are written on every page and document. */
    dateFormat: z.enum(DATE_FORMATS).default(DEFAULT_DATE_FORMAT),
  }),
  customers: z.object({
    defaultAssignee: z.string().nullable(),
    intakeAlertUsers: people,
    duplicateRule: z.enum(["phone", "email", "both", "allow"]),
    archiveDays: z.number().int().min(7, "at least 7 days").max(3650),
    autoArchive: z.boolean(),
  }),
  complaints: z.object({ sales: people, admin: people, general: people }),
  rating: z.object({ reviewLink: https, goodRating: z.number().int().min(1).max(5), lowRatingAlertUsers: people }),
  campaigns: z
    .object({
      batchSize: z.number().int().min(1).max(50),
      intervalMin: z.number().int().min(1).max(240),
      intervalMax: z.number().int().min(1).max(240),
      dailyCap: z.number().int().min(1).max(5000),
      optOutKeywords: z.array(z.string().trim().min(1).max(40)).max(20),
      /** The line added under every campaign message; {{word}} is the opt-out word. Empty = the usual wording. */
      optOutLineAr: z.string().trim().max(200).default(""),
      optOutLineEn: z.string().trim().max(200).default(""),
      /** Protecting QR numbers (lib/inbox/first-contact.ts): new people a day per number, the pause between two, messages before a first answer. */
      newChatsPerDay: z.number().int().min(1).max(200).default(30),
      newChatGapSec: z.number().int().min(0).max(600).default(30),
      newChatMaxUnanswered: z.number().int().min(1).max(10).default(3),
    })
    .refine((c) => c.intervalMin <= c.intervalMax, { message: "shortest wait must not exceed the longest", path: ["intervalMax"] }),
  mail: z.object({
    /** Derived on save: "own" once a server is saved, else "platform". Never chosen by the company. */
    mode: z.enum(["platform", "own"]).optional(),
    provider: z.enum(["gmail", "smtp"]).default("smtp"),
    host: z.string().trim().max(200),
    port: z.number().int().min(1).max(65535),
    user: z.string().trim().max(200),
    from: z.string().trim().max(200),
    password: z.string().optional(), // write-only; empty keeps the saved one
  }),
} as const;

type Schemas = typeof schemas;
type Stored<K extends Section> = z.infer<Schemas[K]>;
export type CompanySettings = { [K in Exclude<Section, "mail">]: Stored<K> } & { region: { country: CountryCode } } & { mail: Omit<Stored<"mail">, "password"> & { hasPassword: boolean } };

const open = (from: string, to: string) => ({ open: true, from, to });
export const DEFAULTS: { [K in Section]: Stored<K> } = {
  company: { legalNameAr: "", legalNameEn: "", licenseNo: "", trn: "", address: "", phone: "", email: "", website: "", logo: null },
  region: {
    timeZone: "Asia/Dubai",
    currency: "AED",
    defaultLocale: "ar",
    workingHours: { sun: open("08:00", "20:00"), mon: open("08:00", "20:00"), tue: open("08:00", "20:00"), wed: open("08:00", "20:00"), thu: open("08:00", "20:00"), fri: { open: false, from: "08:00", to: "20:00" }, sat: open("08:00", "20:00") },
    sendInHoursOnly: true,
    dateFormat: DEFAULT_DATE_FORMAT,
  },
  customers: { defaultAssignee: null, intakeAlertUsers: [], duplicateRule: "phone", archiveDays: 90, autoArchive: true },
  complaints: { sales: [], admin: [], general: [] },
  rating: { reviewLink: "", goodRating: 4, lowRatingAlertUsers: [] },
  campaigns: { batchSize: 10, intervalMin: 5, intervalMax: 10, dailyCap: 200, optOutKeywords: ["إلغاء", "stop", "الغاء"], optOutLineAr: "", optOutLineEn: "", newChatsPerDay: 30, newChatGapSec: 30, newChatMaxUnanswered: 3 },
  mail: { mode: "platform", provider: "smtp", host: "", port: 587, user: "", from: "" },
};

const key = (section: Section) => `settings.${section}`;
const SEALED_MAIL = "settings.mail.password";

/** The phone code a local number is read with, e.g. 968 for a company in Oman. */
export const companyDial = async (tx: Tx) => COUNTRY[(await getCompanySettings(tx)).region.country].dial;

/** Stored values over the defaults (a company with nothing saved gets the defaults). */
export async function getCompanySettings(tx: Tx): Promise<CompanySettings> {
  const rows = await tx
    .select()
    .from(s.setting)
    .where(inArray(s.setting.key, [...SECTIONS.map(key), DEFAULT_ASSIGNEE_KEY, COMPLAINT_WATCHERS_KEY, DUPLICATE_RULE_KEY, SEALED_MAIL]));
  const get = (k: string) => rows.find((r) => r.key === k)?.value as Record<string, unknown> | undefined;
  const merged = Object.fromEntries(SECTIONS.map((sec) => [sec, { ...DEFAULTS[sec], ...(get(key(sec)) ?? {}) }])) as { [K in Section]: Stored<K> };
  // Older keys win until the new section is saved once.
  if (!get(key("customers"))) {
    const a = rows.find((r) => r.key === DEFAULT_ASSIGNEE_KEY)?.value;
    if (typeof a === "string" && a) merged.customers.defaultAssignee = a;
    const d = rows.find((r) => r.key === DUPLICATE_RULE_KEY)?.value;
    if (d === "phone" || d === "email" || d === "both" || d === "allow") merged.customers.duplicateRule = d;
  }
  if (!get(key("complaints"))) {
    const w = get(COMPLAINT_WATCHERS_KEY) as { sales?: string[]; admin?: string[]; general?: string[] } | undefined;
    if (w) merged.complaints = { sales: w.sales ?? [], admin: w.admin ?? [], general: w.general ?? [] };
  }
  merged.region.workingHours = { ...DEFAULTS.region.workingHours, ...merged.region.workingHours };
  const region = { ...merged.region, country: merged.region.country ?? countryOfCurrency(merged.region.currency) };
  const { password: _p, ...mail } = merged.mail as Stored<"mail">;
  void _p;
  return { ...merged, region, mail: { ...mail, hasPassword: !!rows.find((r) => r.key === SEALED_MAIL) } };
}

async function put(tx: Tx, k: string, value: unknown) {
  await tx
    .insert(s.setting)
    .values({ key: k, value })
    .onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value, updatedAt: new Date() } });
}

/** Validates and saves one section; other sections are untouched. Company admins only. */
export async function saveSection(actor: Actor, section: Section, input: unknown) {
  if (actor.kind !== "system" && actor.role !== "admin" && actor.role !== "manager") throw new SettingsError(null, "not allowed");
  if (!SECTIONS.includes(section)) throw new SettingsError(null, "unknown section");
  const parsed = schemas[section].safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new SettingsError(String(issue.path[0] ?? "") || null, issue.message);
  }
  const value = parsed.data as Record<string, unknown>;
  await withActor(actor, async (tx) => {
    if (section === "mail") {
      const { password, ...rest } = value as Stored<"mail">;
      if (rest.provider === "gmail") Object.assign(rest, { host: "smtp.gmail.com", port: 465 });
      const empty = !rest.user && (rest.provider === "gmail" || !rest.host);
      if (empty) {
        // No server: the company sends from the platform's mail, automatically.
        await tx.delete(s.setting).where(eq(s.setting.key, SEALED_MAIL));
        await put(tx, key(section), { ...rest, mode: "platform", host: "", user: "", from: "" });
      } else {
        if (!rest.host || !rest.user) throw new SettingsError(rest.host ? "user" : "host", "server and user are needed");
        if (rest.provider === "gmail" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rest.user)) throw new SettingsError("user", "invalid email");
        const [saved] = await tx.select().from(s.setting).where(eq(s.setting.key, SEALED_MAIL));
        if (!password && !saved) throw new SettingsError("password", "password is required");
        if (password) await put(tx, SEALED_MAIL, seal(password.replace(/\s+/g, ""), "company-smtp"));
        await put(tx, key(section), { ...rest, mode: "own" });
      }
    } else {
      await put(tx, key(section), value);
    }
    // Keep the older keys in step for code that reads them directly.
    if (section === "customers") {
      const c = value as Stored<"customers">;
      await put(tx, DEFAULT_ASSIGNEE_KEY, c.defaultAssignee ?? "");
      await put(tx, DUPLICATE_RULE_KEY, c.duplicateRule);
    }
    if (section === "complaints") await put(tx, COMPLAINT_WATCHERS_KEY, value);
    if (section === "region") {
      // New hours or switch: waiting automatic messages follow them at once.
      const { retimeAutoQueue } = await import("@/lib/automation/engine");
      await retimeAutoQueue(tx, await getCompanySettings(tx));
    }
    await tx.insert(s.auditLog).values({
      actorUserId: actor.kind === "user" ? actor.userId : null,
      entity: "setting",
      entityId: section,
      action: "settings.updated",
      data: section === "mail" ? { ...value, password: value.password ? "(changed)" : undefined } : value,
    });
  });
}

/** Tells the people chosen in "Alerted when a new customer arrives". */
export async function alertNewCustomer(tx: Tx, contact: { id: string; name: string | null; phone: string }, source: string) {
  const ids = (await getCompanySettings(tx)).customers.intakeAlertUsers;
  if (!ids.length) return;
  await tx.insert(s.notification).values(
    ids.map((userId) => ({ userId, kind: "contact_new", title: "عميل جديد", body: `${contact.name ?? `+${contact.phone}`} · ${source}`, link: `/contacts/${contact.id}` })),
  );
}

/* ---------------- working hours ---------------- */

type Hours = CompanySettings["region"]["workingHours"];

/** Day name and minutes since local midnight of `at` in `tz`. */
function localParts(at: Date, tz: string) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const day = get("weekday").toLowerCase().slice(0, 3) as Day;
  return { day, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

export function isOpenAt(hours: Hours, tz: string, at: Date) {
  const { day, minutes } = localParts(at, tz);
  const d = hours[day];
  return !!d?.open && minutes >= mins(d.from) && minutes < mins(d.to);
}

/** `at` itself when open, else the next opening time (searched minute-exact over the next 8 days). */
export function nextOpenAt(hours: Hours, tz: string, at: Date): Date {
  if (isOpenAt(hours, tz, at)) return at;
  if (!DAYS.some((d) => hours[d]?.open)) return at; // no hours set: never hold messages forever
  const { day, minutes } = localParts(at, tz);
  const start = DAYS.indexOf(day);
  for (let i = 0; i < 8; i++) {
    const d = hours[DAYS[(start + i) % 7]];
    if (!d?.open) continue;
    const openMin = mins(d.from);
    if (i === 0 && minutes >= openMin) continue; // today's opening already passed (and we are closed now)
    const delta = i * 1440 + openMin - minutes;
    const t = new Date(at.getTime() + delta * 60_000);
    t.setUTCSeconds(0, 0);
    return t;
  }
  return at;
}


/** Built-in routing switches shown on the automations page (both on by default). */
export async function getRouting(actor: Actor) {
  return withActor(actor, async (tx) => {
    const rows = await tx.select().from(s.setting).where(inArray(s.setting.key, [ROUTING_BY_NUMBER_KEY, ROUTING_FOLLOW_KEY]));
    const v = (k: string) => rows.find((r) => r.key === k)?.value !== false;
    return { byNumber: v(ROUTING_BY_NUMBER_KEY), follow: v(ROUTING_FOLLOW_KEY) };
  });
}

export async function setRouting(actor: Actor, which: "byNumber" | "follow", on: boolean) {
  if (actor.kind !== "system" && actor.role !== "admin") throw new Error("not allowed");
  const key = which === "byNumber" ? ROUTING_BY_NUMBER_KEY : ROUTING_FOLLOW_KEY;
  await withActor(actor, async (tx) => {
    await put(tx, key, on);
    await tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity: "setting", entityId: key, action: "routing.updated", data: { on } });
  });
}
