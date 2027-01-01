import type { CountryCode } from "@/lib/settings/country";
import { and, eq, sql } from "drizzle-orm";
import { getDb, withSystem, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { FEATURE_KEYS } from "@/lib/permissions/features";
import { CONTACT_FIELDS_KEY, type FieldDef, type TypeDef } from "@/lib/work/defaults";

/**
 * The platform's own CRM ("house"): one ordinary company, marked is_operator, that the
 * operator works in like any customer of the platform. Every subscriber company is
 * mirrored there as a customer (external_id "tenant:<company id>") with live fields,
 * an account card whose stage follows the subscription, and a timeline note for every
 * change. Prospects, onboarding, renewals and support are workflows of their own.
 * The house sees only commercial facts about subscribers, never their customers or chats.
 */

const o = (value: string, labelAr: string, labelEn: string) => ({ value, labelAr, labelEn });

export const TENANT_STATUSES = [
  o("trial", "تجريبية", "Trial"),
  o("active", "نشطة", "Active"),
  o("paused", "موقوفة مؤقتاً", "Paused"),
  o("suspended", "موقوفة لعدم الدفع", "Suspended"),
  o("cancelled", "متوقفة نهائياً", "Stopped"),
  o("archived", "محذوفة", "Deleted"),
];
const PLANS = [o("basic", "الأساسية", "Basic"), o("pro", "الاحترافية", "Professional"), o("full", "الكاملة", "Complete"), o("partner", "الشركاء", "Partners")];
const BUSINESS = [
  o("recruitment", "مكتب استقدام", "Recruitment office"),
  o("real_estate", "عقارات", "Real estate"),
  o("clinic", "عيادة / صحة", "Clinic / health"),
  o("retail", "تجزئة ومتاجر", "Retail"),
  o("services", "خدمات", "Services"),
  o("education", "تعليم وتدريب", "Education"),
  o("travel", "سفر وسياحة", "Travel"),
  o("auto", "سيارات", "Automotive"),
  o("other", "أخرى", "Other"),
];

export const HOUSE_FIELDS: FieldDef[] = [
  { key: "company_name", labelAr: "اسم المنشأة", labelEn: "Business name", type: "text", pinned: true },
  { key: "business_type", labelAr: "نوع النشاط", labelEn: "Business type", type: "select", options: BUSINESS, pinned: true },
  { key: "city", labelAr: "المدينة / الإمارة", labelEn: "City / emirate", type: "text" },
  { key: "tenant_status", labelAr: "حالة الاشتراك", labelEn: "Subscription status", type: "select", options: TENANT_STATUSES, pinned: true },
  { key: "tenant_plan", labelAr: "الباقة", labelEn: "Package", type: "select", options: PLANS, pinned: true },
  { key: "tenant_paid_until", labelAr: "مدفوع حتى", labelEn: "Paid until", type: "date", pinned: true },
  { key: "tenant_trial_ends", labelAr: "نهاية التجربة", labelEn: "Trial ends", type: "date" },
  { key: "tenant_users", labelAr: "عدد الموظفين", labelEn: "Staff accounts", type: "number" },
  { key: "tenant_numbers", labelAr: "أرقام واتساب", labelEn: "WhatsApp numbers", type: "number" },
  { key: "tenant_contacts", labelAr: "عملاؤهم", labelEn: "Their customers", type: "number" },
  { key: "tenant_last_login", labelAr: "آخر دخول", labelEn: "Last sign-in", type: "date" },
  { key: "tenant_since", labelAr: "مشترك منذ", labelEn: "Customer since", type: "date" },
  { key: "tenant_slug", labelAr: "الرابط المختصر", labelEn: "Short link", type: "text" },
  { key: "monthly_value", labelAr: "قيمة الاشتراك الشهرية", labelEn: "Monthly value", type: "money" },
];

const LOST = ["السعر مرتفع", "اختار منافساً", "لا يحتاج الآن", "لا يرد", "غير مناسب لنشاطه"];
export const HOUSE_TYPES: TypeDef[] = [
  {
    key: "platform_prospect",
    nameAr: "اكتساب العملاء",
    nameEn: "Prospects",
    position: 1,
    stages: [
      { key: "lead", nameAr: "عميل محتمل", nameEn: "Lead" },
      { key: "contacted", nameAr: "تم التواصل", nameEn: "Contacted" },
      { key: "demo", nameAr: "عرض توضيحي", nameEn: "Demo" },
      { key: "proposal", nameAr: "عرض سعر", nameEn: "Proposal" },
      { key: "negotiation", nameAr: "تفاوض", nameEn: "Negotiation" },
    ],
    fields: [
      { key: "business_type", labelAr: "نوع النشاط", labelEn: "Business type", type: "select", options: BUSINESS },
      { key: "team_size", labelAr: "عدد الموظفين", labelEn: "Team size", type: "number" },
      { key: "numbers_needed", labelAr: "أرقام واتساب المطلوبة", labelEn: "WhatsApp numbers needed", type: "number" },
      { key: "plan_interest", labelAr: "الباقة المتوقعة", labelEn: "Expected package", type: "select", options: PLANS },
      { key: "expected_value", labelAr: "القيمة الشهرية المتوقعة", labelEn: "Expected monthly value", type: "money" },
      {
        key: "lead_source",
        labelAr: "مصدر العميل",
        labelEn: "Lead source",
        type: "select",
        options: [o("website", "الموقع", "Website"), o("whatsapp", "واتساب", "WhatsApp"), o("referral", "توصية", "Referral"), o("social", "التواصل الاجتماعي", "Social media"), o("event", "فعالية / معرض", "Event"), o("outbound", "تواصل مباشر", "Outbound"), o("other", "أخرى", "Other")],
      },
      { key: "current_tool", labelAr: "النظام الحالي", labelEn: "Current tool", type: "text" },
      { key: "next_step", labelAr: "الخطوة التالية", labelEn: "Next step", type: "text" },
      { key: "next_date", labelAr: "موعد المتابعة", labelEn: "Follow-up date", type: "date" },
    ],
    rules: { statuses: ["open", "won", "lost"], lostReasons: LOST, lostNeedsReason: true, titleTemplate: "{{contact.name}}" },
  },
  {
    key: "platform_onboarding",
    nameAr: "تهيئة المشتركين",
    nameEn: "Onboarding",
    position: 2,
    stages: [
      { key: "created", nameAr: "تم إنشاء الحساب", nameEn: "Account created" },
      { key: "numbers", nameAr: "ربط أرقام واتساب", nameEn: "WhatsApp linked" },
      { key: "data", nameAr: "استيراد البيانات", nameEn: "Data imported" },
      { key: "training", nameAr: "تدريب الفريق", nameEn: "Team trained" },
      { key: "live", nameAr: "يعمل بالكامل", nameEn: "Fully live" },
    ],
    fields: [{ key: "notes", labelAr: "ملاحظات التهيئة", labelEn: "Onboarding notes", type: "longtext" }],
    rules: { statuses: ["open", "won", "abandoned"], abandonedReasons: ["لم يكمل العميل", "ألغى الاشتراك"] },
  },
  {
    key: "platform_account",
    nameAr: "حسابات المشتركين",
    nameEn: "Subscriber accounts",
    position: 3,
    stages: TENANT_STATUSES.map((x) => ({ key: x.value, nameAr: x.labelAr, nameEn: x.labelEn })),
    fields: [],
    rules: { statuses: ["open"] },
  },
  {
    key: "platform_renewal",
    nameAr: "التجديدات",
    nameEn: "Renewals",
    position: 4,
    stages: [
      { key: "due", nameAr: "مستحق قريباً", nameEn: "Due soon" },
      { key: "contacted", nameAr: "تم التواصل", nameEn: "Contacted" },
      { key: "invoiced", nameAr: "أُرسلت الفاتورة", nameEn: "Invoiced" },
    ],
    fields: [
      { key: "due_date", labelAr: "تاريخ الاستحقاق", labelEn: "Due date", type: "date" },
      { key: "amount", labelAr: "المبلغ", labelEn: "Amount", type: "money" },
    ],
    rules: { statuses: ["open", "won", "lost"], lostReasons: ["لا يريد التجديد", "السعر", "انتقل لمنافس", "أغلق النشاط"], lostNeedsReason: true },
  },
  {
    key: "platform_support",
    nameAr: "دعم المشتركين",
    nameEn: "Support",
    position: 5,
    stages: [
      { key: "new", nameAr: "جديد", nameEn: "New" },
      { key: "working", nameAr: "قيد المعالجة", nameEn: "In progress" },
      { key: "waiting", nameAr: "بانتظار المشترك", nameEn: "Waiting on customer" },
    ],
    fields: [
      {
        key: "topic",
        labelAr: "الموضوع",
        labelEn: "Topic",
        type: "select",
        options: [o("whatsapp", "ربط واتساب", "WhatsApp link"), o("billing", "الفواتير", "Billing"), o("bug", "خلل", "Bug"), o("training", "تدريب", "Training"), o("feature", "طلب ميزة", "Feature request"), o("other", "أخرى", "Other")],
      },
      { key: "priority", labelAr: "الأولوية", labelEn: "Priority", type: "select", options: [o("high", "عالية", "High"), o("normal", "عادية", "Normal"), o("low", "منخفضة", "Low")] },
    ],
    rules: { statuses: ["open", "won"] },
  },
];
export const HOUSE_TAGS = { tenant: "مشترك في المنصة", prospect: "عميل محتمل" } as const;

const ext = (companyId: string) => `tenant:${companyId}`;
// Raw SQL returns timestamps as strings, Drizzle as Dates: accept both.
const day = (d: Date | string | null | undefined) => (d ? new Date(new Date(d).getTime() + 4 * 3600e3).toISOString().slice(0, 10) : null);

export async function houseId(db: Db = getDb()): Promise<string | null> {
  const [c] = await db.select({ id: s.company.id }).from(s.company).where(eq(s.company.isOperator, true));
  return c?.id ?? null;
}

/** Installs (or tops up) the house's workflows, fields and tags. Idempotent. */
async function seedHouse(tx: Tx) {
  for (const t of HOUSE_TYPES)
    await tx
      .insert(s.workItemType)
      .values({ key: t.key, nameAr: t.nameAr, nameEn: t.nameEn, stages: t.stages, fields: t.fields, rules: t.rules, position: t.position })
      .onConflictDoNothing({ target: [s.workItemType.companyId, s.workItemType.key] });
  const [cur] = await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY));
  const have = (cur?.value as FieldDef[] | undefined) ?? [];
  const merged = [...have, ...HOUSE_FIELDS.filter((f) => !have.some((h) => h.key === f.key))];
  await tx.insert(s.setting).values({ key: CONTACT_FIELDS_KEY, value: merged }).onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value: merged } });
  for (const name of Object.values(HOUSE_TAGS)) await tx.insert(s.tag).values({ name }).onConflictDoNothing();
}

/** Creates the platform's own company the first time; afterwards returns it. Platform admin only. */
export async function ensureHouse(by: { platformRole?: string | null }, name: string, db: Db = getDb()): Promise<{ id: string; created: boolean }> {
  const existing = await houseId(db);
  if (existing) {
    await withSystem(existing, seedHouse, db);
    return { id: existing, created: false };
  }
  if (by.platformRole !== "admin") throw new Error("only the platform admin can create the platform CRM");
  let slug = "platform";
  const [taken] = await db.select({ id: s.company.id }).from(s.company).where(eq(s.company.slug, slug));
  if (taken) slug = `platform-${Date.now().toString(36)}`;
  const [c] = await db
    .insert(s.company)
    .values({ name: name.trim() || "CRM المنصة", slug, plan: "partner", isOperator: true, features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, true])), limits: {} })
    .returning({ id: s.company.id });
  await withSystem(c.id, seedHouse, db);
  await syncAllTenants(db);
  return { id: c.id, created: true };
}

/** Everything the house knows about one subscriber, read inside that subscriber's own scope. */
async function tenantFacts(companyId: string, db: Db) {
  const [c] = await db.select().from(s.company).where(eq(s.company.id, companyId));
  if (!c || c.isOperator || c.isDemo) return null;
  return withSystem(
    companyId,
    async (tx) => {
      const r = (
        await tx.execute<{ users: number; numbers: number; contacts: number; last_login: Date | null; owner_name: string | null; owner_email: string | null; owner_phone: string | null; company_phone: string | null }>(sql`
          SELECT
            (SELECT count(*)::int FROM "user" u WHERE u.active AND u.platform_role IS NULL) AS users,
            (SELECT count(*)::int FROM whatsapp_number n WHERE n.status <> 'archive' AND n.type IN ('sales', 'customer_service', 'promotion')) AS numbers,
            (SELECT count(*)::int FROM contact) AS contacts,
            (SELECT max(se.created_at) FROM session se JOIN "user" u ON u.id = se.user_id OR (u.login_user_id = se.user_id AND se.active_company_id = u.company_id) WHERE u.platform_role IS NULL) AS last_login,
            (SELECT name FROM "user" WHERE role = 'admin' AND platform_role IS NULL ORDER BY created_at LIMIT 1) AS owner_name,
            (SELECT email FROM "user" WHERE role = 'admin' AND platform_role IS NULL ORDER BY created_at LIMIT 1) AS owner_email,
            (SELECT phone FROM "user" WHERE role = 'admin' AND platform_role IS NULL AND coalesce(phone, '') <> '' ORDER BY created_at LIMIT 1) AS owner_phone,
            (SELECT value ->> 'phone' FROM setting WHERE key = 'settings.company') AS company_phone`)
      ).rows[0];
      return { c, ...r };
    },
    db,
  );
}

const typeId = async (tx: Tx, key: string) => (await tx.select({ id: s.workItemType.id }).from(s.workItemType).where(eq(s.workItemType.key, key)))[0]?.id ?? null;

/**
 * Mirrors one subscriber into the house: its customer record, live fields, the account
 * card's stage, and (with event) a dated note on that card. Never throws: a sync problem
 * must not break the platform action that caused it.
 */
export async function syncTenant(companyId: string, event?: string, db: Db = getDb(), opts: { contactId?: string } = {}): Promise<void> {
  try {
    const house = await houseId(db);
    if (!house || house === companyId) return;
    const f = await tenantFacts(companyId, db);
    if (!f) return;
    const { c } = f;
    const phoneReal = (f.owner_phone || f.company_phone || "").replace(/\D/g, "").replace(/^00/, "");
    await withSystem(
      house,
      async (tx) => {
        const fields = {
          company_name: c.name,
          tenant_status: c.status,
          tenant_plan: c.plan,
          tenant_paid_until: day(c.subscriptionEndsAt),
          tenant_trial_ends: day(c.trialEndsAt),
          tenant_users: f.users,
          tenant_numbers: f.numbers,
          tenant_contacts: f.contacts,
          tenant_last_login: day(f.last_login),
          tenant_since: day(c.createdAt),
          tenant_slug: c.slug,
        };
        let [ct] = await tx.select().from(s.contact).where(eq(s.contact.externalId, ext(companyId)));
        if (!ct && opts.contactId) {
          [ct] = await tx.select().from(s.contact).where(eq(s.contact.id, opts.contactId));
          if (ct) await tx.update(s.contact).set({ externalId: ext(companyId) }).where(eq(s.contact.id, ct.id));
        }
        if (!ct) {
          // A won prospect with the same phone becomes this subscriber's record.
          if (phoneReal.length >= 8) [ct] = await tx.select().from(s.contact).where(eq(s.contact.phone, phoneReal));
          if (ct) await tx.update(s.contact).set({ externalId: ext(companyId) }).where(eq(s.contact.id, ct.id));
        }
        if (!ct) {
          // Without a known phone the record gets a placeholder that can never be messaged (and DND on).
          const phone = phoneReal.length >= 8 ? phoneReal : `tenant-${c.slug}`;
          [ct] = await tx
            .insert(s.contact)
            .values({ phone, name: f.owner_name ? `${f.owner_name} — ${c.name}` : c.name, email: f.owner_email, source: "platform", externalId: ext(companyId), custom: fields, dnd: phone.startsWith("tenant-") })
            .onConflictDoNothing()
            .returning();
          if (!ct) return;
        } else {
          const custom = { ...(ct.custom as Record<string, unknown>), ...fields };
          const set: Partial<typeof s.contact.$inferInsert> = { custom, updatedAt: new Date() };
          if (ct.phone.startsWith("tenant-") && phoneReal.length >= 8) {
            const [clash] = await tx.select({ id: s.contact.id }).from(s.contact).where(eq(s.contact.phone, phoneReal));
            if (!clash) Object.assign(set, { phone: phoneReal, dnd: false });
          }
          if (!ct.email && f.owner_email) set.email = f.owner_email;
          await tx.update(s.contact).set(set).where(eq(s.contact.id, ct.id));
        }
        const [tg] = await tx.select({ id: s.tag.id }).from(s.tag).where(eq(s.tag.name, HOUSE_TAGS.tenant));
        if (tg) await tx.insert(s.contactTag).values({ contactId: ct.id, tagId: tg.id }).onConflictDoNothing();
        const [pt] = await tx.select({ id: s.tag.id }).from(s.tag).where(eq(s.tag.name, HOUSE_TAGS.prospect));
        if (pt) await tx.delete(s.contactTag).where(and(eq(s.contactTag.contactId, ct.id), eq(s.contactTag.tagId, pt.id)));
        // The account card: one per subscriber, its stage follows the subscription status.
        const acc = await typeId(tx, "platform_account");
        if (!acc) return;
        let [card] = await tx.select().from(s.workItem).where(and(eq(s.workItem.typeId, acc), eq(s.workItem.contactId, ct.id)));
        if (!card) [card] = await tx.insert(s.workItem).values({ typeId: acc, contactId: ct.id, title: c.name, stage: c.status, data: {}, source: "platform" }).returning();
        else if (card.stage !== c.status || card.title !== c.name || card.archivedAt)
          await tx.update(s.workItem).set({ stage: c.status, title: c.name, archivedAt: null, lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(s.workItem.id, card.id));
        if (event) {
          await tx.insert(s.workItemNote).values({ workItemId: card.id, body: event });
          await tx.update(s.contact).set({ lastActivityAt: new Date() }).where(eq(s.contact.id, ct.id));
        }
      },
      db,
    );
  } catch (e) {
    console.error(`house sync for company ${companyId} failed`, e);
  }
}

export async function syncAllTenants(db: Db = getDb()) {
  const rows = await db.select({ id: s.company.id }).from(s.company).where(and(eq(s.company.isOperator, false), eq(s.company.isDemo, false)));
  for (const r of rows) await syncTenant(r.id, undefined, db);
  return rows.length;
}

/**
 * Worker step (cheap, safe to run every tick): a renewal card for each paid subscriber whose
 * paid-until or trial end falls within the notice window, once per due date; plus a refresh
 * of the live fields at most every 6 hours.
 */
export async function sweepHouse(db: Db = getDb(), now = new Date(), opts: { noticeDays: number; freePlans: string[] } = { noticeDays: 14, freePlans: ["partner"] }) {
  const house = await houseId(db);
  if (!house) return 0;
  const edge = new Date(now.getTime() + opts.noticeDays * 86_400_000);
  const due = await db
    .select()
    .from(s.company)
    .where(
      sql`${s.company.isOperator} = false AND ${s.company.status} IN ('active','trial')
        AND ((${s.company.status} = 'active' AND ${s.company.subscriptionEndsAt} IS NOT NULL AND ${s.company.subscriptionEndsAt} <= ${edge})
          OR (${s.company.status} = 'trial' AND ${s.company.trialEndsAt} IS NOT NULL AND ${s.company.trialEndsAt} <= ${edge}))`,
    );
  let made = 0;
  for (const c of due) {
    if (opts.freePlans.includes(c.plan)) continue;
    const when = c.status === "trial" ? c.trialEndsAt! : c.subscriptionEndsAt!;
    const dueDate = day(when)!;
    await syncTenant(c.id, undefined, db);
    made += await withSystem(
      house,
      async (tx) => {
        const rt = await typeId(tx, "platform_renewal");
        const [ct] = await tx.select({ id: s.contact.id }).from(s.contact).where(eq(s.contact.externalId, ext(c.id)));
        if (!rt || !ct) return 0;
        const [have] = await tx.select({ id: s.workItem.id }).from(s.workItem).where(and(eq(s.workItem.typeId, rt), eq(s.workItem.contactId, ct.id), sql`${s.workItem.data} ->> 'due_date' = ${dueDate}`));
        if (have) return 0;
        await tx.insert(s.workItem).values({
          typeId: rt,
          contactId: ct.id,
          stage: "due",
          title: c.status === "trial" ? `تحويل من التجربة — ${c.name}` : `تجديد — ${c.name}`,
          data: { due_date: dueDate },
          source: "platform",
        });
        return 1;
      },
      db,
    );
  }
  // Keep usage figures fresh without doing it on every tick.
  const [{ stale }] = (await db.execute<{ stale: boolean }>(sql`SELECT coalesce((SELECT updated_at < now() - interval '6 hours' FROM platform_setting WHERE key = 'house.synced'), true) AS stale`)).rows;
  if (stale) {
    await syncAllTenants(db);
    await db.insert(s.platformSetting).values({ key: "house.synced", value: { at: now.toISOString() } }).onConflictDoUpdate({ target: s.platformSetting.key, set: { value: { at: now.toISOString() }, updatedAt: new Date() } });
  }
  return made;
}

/** A won prospect becomes a company on the platform: creates it, links the customer record, closes the card as won, opens onboarding. */
export async function convertProspect(
  by: { id: string; platformRole?: string | null; platformPermissions?: Record<string, boolean> },
  workItemId: string,
  v: { name: string; slug?: string; country?: CountryCode; plan: string; trialDays: number; ownerName: string; ownerEmail: string },
  db: Db = getDb(),
) {
  if (by.platformRole !== "admin") throw new Error("forbidden");
  const house = await houseId(db);
  if (!house) throw new Error("no platform CRM");
  const card = await withSystem(house, async (tx) => (await tx.select().from(s.workItem).where(eq(s.workItem.id, workItemId)))[0], db);
  if (!card) throw new Error("card not found");
  const { createCompany } = await import("./companies");
  const { setCompanyPlan, setCompanyService, PLAN_KEYS } = await import("./plans");
  const made = await createCompany(by as never, { name: v.name, slug: v.slug, country: v.country, owner: { name: v.ownerName, email: v.ownerEmail, password: "" }, houseContactId: card.contactId }, db);
  if ((PLAN_KEYS as readonly string[]).includes(v.plan)) await setCompanyPlan(by as never, made.companyId, v.plan as "full", db);
  if (v.trialDays > 0) await setCompanyService(by as never, made.companyId, { status: "trial", trialEndsAt: new Date(Date.now() + v.trialDays * 86_400_000) }, db);
  await withSystem(
    house,
    async (tx) => {
      await tx.update(s.workItem).set({ status: "won", closedAt: new Date(), lastActivityAt: new Date(), data: { ...(card.data as object), tenant_id: made.companyId } }).where(eq(s.workItem.id, card.id));
      await tx.insert(s.workItemNote).values({ workItemId: card.id, body: `أُنشئت الشركة «${v.name}» على المنصة وأُرسلت دعوة المالك إلى ${v.ownerEmail}.` });
      const ob = await typeId(tx, "platform_onboarding");
      if (ob) await tx.insert(s.workItem).values({ typeId: ob, contactId: card.contactId, title: v.name, stage: "created", data: {}, source: "platform" });
    },
    db,
  );
  await syncTenant(made.companyId, `بدأ الاشتراك من بطاقة العميل المحتمل.`, db);
  return made;
}
