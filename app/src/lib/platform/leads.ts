import { contactByPhone } from "@/lib/contacts/lookup";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, withSystem, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { emit } from "@/lib/automation/emit";
import { toInternational } from "@/lib/forms/phone";
import { alertNewCustomer } from "@/lib/settings/company";
import { DEFAULT_ASSIGNEE_KEY } from "@/lib/settings/keys";
import { applyTitleTemplate } from "@/lib/work/title-apply";
import { HOUSE_TAGS, houseId } from "./house";

/** A subscription request from the sales page. It becomes a prospect in the platform's own CRM. */
export type LeadInput = { company?: unknown; name?: unknown; phone?: unknown; users?: unknown; numbers?: unknown; plan?: unknown; note?: unknown; lang?: unknown; via?: unknown };
export class LeadError extends Error {
  constructor(public field: "company" | "name" | "phone" | null, message: string) {
    super(message);
  }
}
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const count = (v: unknown) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 && n < 10_000 ? n : null;
};

export async function receiveLead(raw: LeadInput, db: Db = getDb()) {
  const company = text(raw.company, 120), name = text(raw.name, 120), note = typeof raw.note === "string" ? raw.note.trim().slice(0, 1500) : "";
  if (!company) throw new LeadError("company", "required");
  if (!name) throw new LeadError("name", "required");
  const phone = toInternational(text(raw.phone, 40).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660)));
  if (!phone) throw new LeadError("phone", "invalid phone");
  const plan = ["basic", "pro", "full"].includes(String(raw.plan)) ? String(raw.plan) : null;
  const users = count(raw.users), numbers = count(raw.numbers), via = text(raw.via, 160);
  const house = await houseId(db);
  if (!house) throw new Error("the platform CRM has not been opened yet");

  return withSystem(
    house,
    async (tx) => {
      const data = { lead_source: "website", ...(users ? { team_size: users } : {}), ...(numbers ? { numbers_needed: numbers } : {}), ...(plan ? { plan_interest: plan } : {}) };
      let c = (await contactByPhone(tx, phone))?.contact;
      if (!c) {
        const [def] = await tx.select({ v: s.setting.value }).from(s.setting).where(eq(s.setting.key, DEFAULT_ASSIGNEE_KEY));
        [c] = await tx
          .insert(s.contact)
          .values({ phone, name, custom: { company_name: company }, source: "website", ownerUserId: (def?.v as string) || null, consent: { source: "sales page", at: new Date().toISOString() }, lastActivityAt: new Date() })
          .returning();
        const [tag] = await tx.select({ id: s.tag.id }).from(s.tag).where(eq(s.tag.name, HOUSE_TAGS.prospect));
        if (tag) await tx.insert(s.contactTag).values({ contactId: c.id, tagId: tag.id }).onConflictDoNothing();
        await emit(tx, "contact.created", { contactId: c.id, source: "form" });
      }
      const [type] = await tx.select().from(s.workItemType).where(eq(s.workItemType.key, "platform_prospect"));
      if (!type) throw new Error("the prospects workflow is missing");
      const body = [`طلب اشتراك من الموقع (${raw.lang === "en" ? "بالإنجليزية" : "بالعربية"})`, `الشركة: ${company}`, `الاسم: ${name}`, users && `الموظفون: ${users}`, numbers && `الأرقام: ${numbers}`, note && `الرسالة: ${note}`, via && `جاء من: ${via}`].filter(Boolean).join("\n");
      // Someone who writes twice stays one open card, with a second note. What was known before is not overwritten.
      let [card] = await tx.select().from(s.workItem).where(and(eq(s.workItem.typeId, type.id), eq(s.workItem.contactId, c.id), inArray(s.workItem.status, ["open"]))).limit(1);
      const fresh = !card;
      if (!card) {
        const stages = type.stages as { key: string }[];
        [card] = await tx.insert(s.workItem).values({ typeId: type.id, contactId: c.id, title: company, stage: stages[0].key, data, assigneeUserId: c.ownerUserId, source: "form_link", lastActivityAt: new Date() }).returning();
        await applyTitleTemplate(tx, card.id);
        await emit(tx, "item.created", { workItemId: card.id, contactId: c.id, typeKey: type.key, source: "form" });
      } else {
        await tx.update(s.workItem).set({ data: sql`${JSON.stringify(data)}::jsonb || ${s.workItem.data}`, archivedAt: null, lastActivityAt: new Date(), updatedAt: new Date() }).where(eq(s.workItem.id, card.id));
      }
      await tx.insert(s.workItemNote).values({ workItemId: card.id, body });
      await alertNewCustomer(tx, { id: c.id, name: `${name}، ${company}`, phone }, "طلب اشتراك من الموقع");
      // Nobody chosen for alerts yet: the platform CRM's managers hear about it anyway, so no request sits unseen.
      const admins = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.role, "admin"), eq(s.user.active, true)));
      const to = new Set([...(c.ownerUserId ? [c.ownerUserId] : []), ...admins.map((a) => a.id)]);
      if (to.size) await tx.insert(s.notification).values([...to].map((userId) => ({ userId, kind: "contact_new", title: "طلب اشتراك من الموقع", body: `${name}، ${company}`, link: `/work/item/${card.id}` })));
      return { contactId: c.id, cardId: card.id, fresh };
    },
    db,
  );
}
