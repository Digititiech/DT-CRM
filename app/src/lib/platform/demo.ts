import { randomBytes, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, withSystem, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { FEATURE_KEYS } from "@/lib/permissions/features";
import { CONTACT_FIELDS_KEY, type FieldDef, type TypeDef } from "@/lib/work/defaults";
import { canPlatform, type PlatformActor } from "./staff";

/**
 * The demo account: a company full of invented sample data for showing and trying the
 * platform. Nothing in it ever reaches the outside world: messages are recorded as sent
 * but never handed to WhatsApp, numbers cannot be linked, campaigns cannot be launched,
 * no mail leaves, and the background worker skips it. A visitor link (off by default)
 * signs anyone holding it in as the demo's own admin; the data can be reset at any time.
 */
export const DEMO_REFUSED = "الحساب التجريبي للعرض فقط: لا يُربط فيه رقم حقيقي ولا تُرسل منه رسائل أو حملات أو بريد.";
const VISITOR_EMAIL = "visitor@demo.dtcrm.invalid";
const KEY = "demo";

export async function isDemoCompany(companyId: string | null | undefined, db: Db = getDb()) {
  if (!companyId) return false;
  const [c] = await db.select({ d: s.company.isDemo }).from(s.company).where(eq(s.company.id, companyId));
  return !!c?.d;
}

export async function demoCompanyId(db: Db = getDb()) {
  const [c] = await db.select({ id: s.company.id }).from(s.company).where(eq(s.company.isDemo, true));
  return c?.id ?? null;
}

/** What the operator calls the demo and its people. Kept outside the account, so a reset does not lose it. */
export type DemoNames = { company: string; manager: string; staff: [string, string, string] };
export const DEMO_NAMES: DemoNames = { company: "شركة الواحة للتجارة (عرض تجريبي)", manager: "مدير العرض", staff: ["خالد المنصوري", "ريم الحمادي", "سلمى العلي"] };
type DemoSettings = { linkToken: string | null; linkOn: boolean; resetAt: string | null; daily: boolean; names: DemoNames };
export async function demoSettings(db: Db = getDb()): Promise<DemoSettings> {
  const [r] = await db.select().from(s.platformSetting).where(eq(s.platformSetting.key, KEY));
  return { linkToken: null, linkOn: false, resetAt: null, daily: true, names: DEMO_NAMES, ...((r?.value ?? {}) as Partial<DemoSettings>) };
}
async function saveDemoSettings(v: DemoSettings, db: Db) {
  await db.insert(s.platformSetting).values({ key: KEY, value: v }).onConflictDoUpdate({ target: s.platformSetting.key, set: { value: v, updatedAt: new Date() } });
}

/** Turns the visitor link on (with a fresh secret when asked) or off. Platform admin only. */
export async function setDemoLink(by: PlatformActor, on: boolean, renew = false, db: Db = getDb()) {
  if (by.platformRole !== "admin") throw new Error("forbidden");
  const cur = await demoSettings(db);
  const linkToken = renew || !cur.linkToken ? randomBytes(18).toString("base64url") : cur.linkToken;
  await saveDemoSettings({ ...cur, linkOn: on, linkToken }, db);
  return linkToken;
}

const STAFF_EMAILS = ["khalid@demo.dtcrm.invalid", "reem@demo.dtcrm.invalid", "salma@demo.dtcrm.invalid"];
const NUMBER_LABELS = (n: DemoNames) => [`مبيعات — ${n.staff[0].split(" ")[0]}`, `مبيعات — ${n.staff[1].split(" ")[0]}`];

/** Renames the demo and its people at once, without touching its data, and says whether it starts fresh every day. */
export async function customizeDemo(by: PlatformActor, v: { company: string; manager: string; staff: string[]; daily: boolean }, db: Db = getDb()) {
  if (by.platformRole !== "admin") throw new Error("forbidden");
  const id = await demoCompanyId(db);
  if (!id) throw new Error("no demo account yet");
  const cur = await demoSettings(db);
  const word = (x: string | undefined, old: string) => x?.trim().slice(0, 80) || old;
  const names: DemoNames = { company: word(v.company, cur.names.company), manager: word(v.manager, cur.names.manager), staff: cur.names.staff.map((o, i) => word(v.staff[i], o)) as DemoNames["staff"] };
  await db.update(s.company).set({ name: names.company }).where(eq(s.company.id, id));
  await withSystem(id, async (tx) => {
    for (const [email, name] of [[VISITOR_EMAIL, names.manager], ...STAFF_EMAILS.map((e, i) => [e, names.staff[i]])]) await tx.update(s.user).set({ name }).where(eq(s.user.email, email));
    const old = NUMBER_LABELS(cur.names), now = NUMBER_LABELS(names);
    for (const i of [0, 1]) await tx.update(s.whatsappNumber).set({ label: now[i] }).where(eq(s.whatsappNumber.label, old[i]));
  }, db);
  await saveDemoSettings({ ...cur, names, daily: v.daily }, db);
}

/** The demo's admin account a visitor link signs into, if the link is on and matches. */
export async function visitorForToken(token: string, db: Db = getDb()) {
  const st = await demoSettings(db);
  if (!st.linkOn || !st.linkToken || token.length !== st.linkToken.length) return null;
  const { timingSafeEqual } = await import("node:crypto");
  if (!timingSafeEqual(Buffer.from(token), Buffer.from(st.linkToken))) return null;
  const id = await demoCompanyId(db);
  if (!id) return null;
  const [u] = await db.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, VISITOR_EMAIL));
  return u?.id ?? null;
}

/* ---------------------------------------------------------------- sample data */

const o = (value: string, labelAr: string, labelEn: string) => ({ value, labelAr, labelEn });
const CITIES = [o("abu_dhabi", "أبوظبي", "Abu Dhabi"), o("dubai", "دبي", "Dubai"), o("sharjah", "الشارقة", "Sharjah"), o("al_ain", "العين", "Al Ain"), o("ajman", "عجمان", "Ajman")];
const INTERESTS = [o("product", "منتج", "Product"), o("service", "خدمة", "Service"), o("subscription", "اشتراك", "Subscription"), o("maintenance", "صيانة", "Maintenance")];
const SOURCES = ["واتساب", "إنستغرام", "الموقع", "توصية", "إعلان جوجل"];

export const DEMO_FIELDS: FieldDef[] = [
  { key: "city", labelAr: "المدينة", labelEn: "City", type: "select", options: CITIES, pinned: true },
  { key: "interest", labelAr: "الاهتمام", labelEn: "Interest", type: "select", options: INTERESTS, pinned: true },
  { key: "budget", labelAr: "الميزانية", labelEn: "Budget", type: "money" },
  { key: "company", labelAr: "جهة العمل", labelEn: "Employer", type: "text" },
];

export const DEMO_TYPES: TypeDef[] = [
  {
    key: "sales",
    nameAr: "طلبات المبيعات",
    nameEn: "Sales requests",
    position: 1,
    stages: [
      { key: "new", nameAr: "طلب جديد", nameEn: "New" },
      { key: "contacted", nameAr: "تم التواصل", nameEn: "Contacted" },
      { key: "quote", nameAr: "عرض سعر", nameEn: "Quote sent" },
      { key: "followup", nameAr: "متابعة", nameEn: "Follow-up" },
    ],
    fields: [
      { key: "product", labelAr: "المطلوب", labelEn: "Requested", type: "select", options: INTERESTS },
      { key: "amount", labelAr: "قيمة العرض", labelEn: "Quote value", type: "money" },
      { key: "next_date", labelAr: "موعد المتابعة", labelEn: "Follow-up date", type: "date" },
    ],
    rules: { statuses: ["open", "won", "lost"], lostReasons: ["السعر", "اختار منافساً", "لا يرد", "أجّل الشراء"], lostNeedsReason: true, titleTemplate: "{{contact.name}}" },
  },
  {
    key: "complaints",
    nameAr: "الشكاوى والملاحظات",
    nameEn: "Complaints",
    position: 2,
    stages: [
      { key: "new", nameAr: "جديدة", nameEn: "New" },
      { key: "review", nameAr: "قيد المراجعة", nameEn: "Under review" },
      { key: "waiting", nameAr: "بانتظار العميل", nameEn: "Waiting on customer" },
    ],
    fields: [
      { key: "topic", labelAr: "الموضوع", labelEn: "Topic", type: "select", options: [o("delay", "تأخير", "Delay"), o("quality", "جودة", "Quality"), o("billing", "فاتورة", "Billing"), o("staff", "تعامل الموظف", "Staff")] },
      { key: "priority", labelAr: "الأولوية", labelEn: "Priority", type: "select", options: [o("high", "عالية", "High"), o("normal", "عادية", "Normal")] },
    ],
    rules: { statuses: ["open", "won"] },
  },
  {
    key: "after_sale",
    nameAr: "ما بعد البيع",
    nameEn: "After sale",
    position: 3,
    stages: [
      { key: "delivery", nameAr: "التسليم", nameEn: "Delivery" },
      { key: "setup", nameAr: "التركيب والتشغيل", nameEn: "Setup" },
      { key: "rating", nameAr: "طلب التقييم", nameEn: "Rating" },
    ],
    fields: [{ key: "score", labelAr: "التقييم من 5", labelEn: "Score out of 5", type: "number" }],
    rules: { statuses: ["open", "won"] },
  },
];

const FIRST = ["محمد", "أحمد", "سارة", "فاطمة", "عبدالله", "مريم", "خالد", "نورة", "يوسف", "هند", "سعيد", "ليلى", "حمد", "عائشة", "راشد", "شيخة", "عمر", "دانة", "سلطان", "آمنة"];
const LAST = ["الكعبي", "النعيمي", "الظاهري", "المزروعي", "الشامسي", "السويدي", "البلوشي", "الحوسني", "المهيري", "القبيسي", "العامري", "الزعابي"];
const CHATS: [string, "in" | "out"][][] = [
  [["السلام عليكم، أبي أعرف الأسعار لو سمحتوا", "in"], ["وعليكم السلام، أهلاً بك! أرسل لك قائمة الأسعار الآن.", "out"], ["تمام، وفيه عرض هالشهر؟", "in"]],
  [["مرحبا، متى يوصل الطلب؟", "in"], ["أهلاً، طلبك في الطريق ويوصلك اليوم قبل الساعة 6 مساءً.", "out"], ["مشكورين 🙏", "in"]],
  [["أبي أحجز موعد زيارة", "in"], ["أكيد، يناسبك يوم الأحد الساعة 11 صباحاً؟", "out"], ["الأحد مناسب", "in"], ["تم الحجز، نشوفك الأحد إن شاء الله.", "out"]],
  [["عندي ملاحظة على آخر خدمة", "in"], ["نعتذر عن أي إزعاج، ممكن توضح لنا الملاحظة؟", "out"]],
  [["هل عندكم توصيل للعين؟", "in"], ["نعم، التوصيل متاح لكل الإمارات.", "out"], ["ممتاز، أبي أطلب", "in"]],
  [["شكراً على الخدمة الممتازة", "in"], ["شكراً لك! يسعدنا تقييمك على الرابط التالي.", "out"]],
];

const pick = <T,>(a: T[], i: number) => a[i % a.length];
const day = 86_400_000;

async function seedDemo(tx: Tx, companyId: string, now: Date, names: DemoNames) {
  const users = [
    { id: randomUUID(), name: names.manager, email: VISITOR_EMAIL, role: "admin" as const },
    { id: randomUUID(), name: names.staff[0], email: STAFF_EMAILS[0], role: "agent" as const },
    { id: randomUUID(), name: names.staff[1], email: STAFF_EMAILS[1], role: "agent" as const },
    { id: randomUUID(), name: names.staff[2], email: STAFF_EMAILS[2], role: "agent" as const },
  ];
  for (const u of users) await tx.insert(s.user).values({ ...u, companyId, emailVerified: true, active: true });
  const [admin, sales1, sales2, cs] = users;

  for (const t of DEMO_TYPES)
    await tx.insert(s.workItemType).values({ key: t.key, nameAr: t.nameAr, nameEn: t.nameEn, stages: t.stages, fields: t.fields, rules: t.rules, position: t.position });
  await tx.insert(s.setting).values({ key: CONTACT_FIELDS_KEY, value: DEMO_FIELDS });
  const types = Object.fromEntries((await tx.select({ id: s.workItemType.id, key: s.workItemType.key }).from(s.workItemType)).map((t) => [t.key, t.id]));

  const numbers = await tx
    .insert(s.whatsappNumber)
    .values([
      { label: NUMBER_LABELS(names)[0], type: "sales", ownerUserId: sales1.id, status: "connected", lastSyncAt: new Date() },
      { label: NUMBER_LABELS(names)[1], type: "sales", ownerUserId: sales2.id, status: "connected", lastSyncAt: new Date() },
      { label: "خدمة العملاء", type: "customer_service", ownerUserId: cs.id, status: "connected", lastSyncAt: new Date() },
    ])
    .returning({ id: s.whatsappNumber.id });

  const tagRows = await tx.insert(s.tag).values([{ name: "VIP" }, { name: "عميل جديد" }, { name: "متابعة عاجلة" }]).returning({ id: s.tag.id });

  await tx.insert(s.messageTemplate).values([
    { name: "ترحيب", category: "عام", bodyAr: "أهلاً {{contact.first_name}}، شكراً لتواصلك معنا. كيف نقدر نخدمك اليوم؟", bodyEn: "Hi {{contact.first_name}}, thanks for reaching out. How can we help today?" },
    { name: "عرض سعر", category: "مبيعات", bodyAr: "مرحباً {{contact.first_name}}، هذا عرض السعر المطلوب. العرض ساري لمدة 7 أيام.", bodyEn: "Hello {{contact.first_name}}, here is your quote, valid for 7 days." },
    { name: "طلب تقييم", category: "ما بعد البيع", bodyAr: "يسعدنا رأيك يا {{contact.first_name}}! قيّم تجربتك معنا من 1 إلى 5.", bodyEn: "We'd love your feedback, {{contact.first_name}}! Rate us from 1 to 5." },
  ]);

  const owners = [sales1.id, sales2.id, cs.id, null];
  for (let i = 0; i < 64; i++) {
    const name = `${pick(FIRST, i * 7 + 3)} ${pick(LAST, i * 5 + 1)}`;
    const created = new Date(now.getTime() - ((i * 37) % 85) * day - (i % 9) * 3600e3);
    const [c] = await tx
      .insert(s.contact)
      .values({
        // Invented numbers in a block that is never assigned to anyone.
        phone: `97150000${String(1000 + i)}`,
        name,
        email: i % 3 === 0 ? `demo${i}@example.com` : null,
        source: pick(SOURCES, i),
        ownerUserId: pick(owners, i),
        custom: { city: pick(CITIES, i).value, interest: pick(INTERESTS, i * 3).value, budget: 1500 + ((i * 739) % 9000), company: i % 4 === 0 ? "شركة الخليج للتجارة" : undefined },
        dnd: i % 17 === 0,
        createdAt: created,
        lastActivityAt: new Date(now.getTime() - ((i * 13) % 20) * day),
      })
      .returning({ id: s.contact.id });
    if (i % 4 === 0) await tx.insert(s.contactTag).values({ contactId: c.id, tagId: pick(tagRows, i).id });

    // A chat for most customers, on their owner's number.
    if (i < 40) {
      const numberId = numbers[pick(owners, i) === cs.id ? 2 : i % 2].id;
      const lines = pick(CHATS, i);
      // The last line lands in the past: at least 10 minutes ago.
      const start = new Date(now.getTime() - ((i * 11) % 9) * day - (i % 5) * 3600e3 - (lines.length * 240_000 + 600_000));
      const unread = lines[lines.length - 1][1] === "in" && i % 3 !== 2 ? 1 : 0;
      const [cv] = await tx
        .insert(s.conversation)
        .values({ contactId: c.id, numberId, lastMessageAt: new Date(start.getTime() + lines.length * 240_000), unreadCount: unread })
        .returning({ id: s.conversation.id });
      await tx.insert(s.message).values(
        lines.map(([body, dir], k) => ({
          conversationId: cv.id,
          direction: dir,
          body,
          status: dir === "in" ? "received" : "read",
          sentByUserId: dir === "out" ? pick(owners, i) ?? sales1.id : null,
          externalId: `demo-${i}-${k}`,
          createdAt: new Date(start.getTime() + k * 240_000),
        })),
      );
    }

    // Cards across the workflows and their stages.
    if (i < 46) {
      const key = i % 5 === 3 ? "complaints" : i % 7 === 5 ? "after_sale" : "sales";
      const t = DEMO_TYPES.find((x) => x.key === key)!;
      const closed = key === "sales" && i % 6 === 0 ? "won" : key === "sales" && i % 6 === 1 ? "lost" : key !== "sales" && i % 4 === 0 ? "won" : "open";
      await tx.insert(s.workItem).values({
        typeId: types[key],
        contactId: c.id,
        title: name,
        stage: pick(t.stages, i).key,
        ...(i % 3 === 0 ? { source: "form_link" } : i % 3 === 1 ? { source: "staff", createdByUserId: cs.id, createdByName: cs.name } : { source: "form_staff", createdByUserId: sales1.id, createdByName: sales1.name }),
        status: closed,
        statusReason: closed === "lost" ? pick(["السعر", "اختار منافساً", "لا يرد"], i) : null,
        closedAt: closed === "open" ? null : new Date(now.getTime() - (i % 10) * day),
        assigneeUserId: key === "complaints" ? cs.id : pick([sales1.id, sales2.id], i),
        data: key === "sales" ? { product: pick(INTERESTS, i).value, amount: 2000 + ((i * 911) % 12000) } : key === "complaints" ? { topic: pick(["delay", "quality", "billing", "staff"], i), priority: i % 2 ? "high" : "normal" } : {},
        createdAt: new Date(now.getTime() - ((i * 17) % 40) * day),
        lastActivityAt: new Date(now.getTime() - ((i * 7) % 12) * day),
      });
    }

    if (i < 12)
      await tx.insert(s.task).values({
        title: pick(["اتصال متابعة", "إرسال عرض السعر", "تأكيد موعد التسليم", "الرد على الشكوى", "طلب تقييم"], i),
        assigneeUserId: pick([sales1.id, sales2.id, cs.id], i),
        createdByUserId: admin.id,
        contactId: c.id,
        dueAt: new Date(now.getTime() + ((i % 5) - 2) * day + 10 * 3600e3),
      });
  }
}

async function createDemoRow(db: Db, name: string) {
  const [c] = await db
    .insert(s.company)
    .values({ name, slug: `demo-${randomBytes(3).toString("hex")}`, plan: "full", isDemo: true, features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, true])), limits: {} })
    .returning({ id: s.company.id });
  return c.id;
}

/** Creates the demo account with sample data (or returns the existing one). */
export async function ensureDemo(by: PlatformActor, db: Db = getDb(), now = new Date()) {
  if (!canPlatform(by, "companies.edit")) throw new Error("forbidden");
  const existing = await demoCompanyId(db);
  if (existing) return { id: existing, created: false };
  const { names } = await demoSettings(db);
  const id = await createDemoRow(db, names.company);
  await withSystem(id, (tx) => seedDemo(tx, id, now, names), db);
  return { id, created: true };
}

/** Wipes the demo account and builds it again with fresh sample data. Visitors are signed out. */
export async function resetDemo(by: PlatformActor | null, db: Db = getDb(), now = new Date()) {
  if (by && !canPlatform(by, "companies.edit")) throw new Error("forbidden");
  const old = await demoCompanyId(db);
  const st = await demoSettings(db);
  if (old) await db.delete(s.company).where(eq(s.company.id, old)); // cascades to every row, users and sessions included
  const id = await createDemoRow(db, st.names.company);
  await withSystem(id, (tx) => seedDemo(tx, id, now, st.names), db);
  await saveDemoSettings({ ...st, resetAt: now.toISOString() }, db);
  return id;
}

/** Worker step: while the visitor link is on, the demo starts fresh once a day. */
export async function autoResetDemo(db: Db = getDb(), now = new Date()) {
  const st = await demoSettings(db);
  if (!st.linkOn || !st.daily || !(await demoCompanyId(db))) return false;
  if (st.resetAt && now.getTime() - new Date(st.resetAt).getTime() < day) return false;
  await resetDemo(null, db, now);
  return true;
}
