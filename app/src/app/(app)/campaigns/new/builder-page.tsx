import { QR_TYPES } from "@/lib/channels";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, ne, sql, inArray } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { DAYS, getCompanySettings } from "@/lib/settings/company";
import { contactFieldDefs } from "@/lib/contacts/fields-admin";
import { CampaignBuilder, type Draft } from "./builder";
import { getCampaign } from "@/lib/campaigns/service";
import { notFound } from "next/navigation";

/** The campaign builder, for a new campaign or a saved draft. */
export async function BuilderPage({ preset, draftId }: { preset: { contactIds?: string[]; contactQuery?: string } | null; draftId?: string }) {
  const user = await requireFeature("campaigns");
  if (!abilities(user).can("campaigns", "write") || user.role === "agent") redirect("/campaigns");
  const t = await getTranslations("campaigns");
  const locale = await getLocale();
  const c = draftId ? await getCampaign(actorOf(user), draftId) : null;
  if (draftId && !c) notFound();
  if (c && c.status !== "draft") redirect("/campaigns");
  const draft: Draft | null = c
    ? {
        id: c.id,
        name: c.name,
        templateId: c.templateId,
        bodyAr: c.bodyAr ?? "",
        bodyEn: c.bodyEn ?? "",
        media: c.attachmentPath && c.attachmentMime ? { mime: c.attachmentMime, name: c.attachmentName ?? "" } : null,
        audience: c.audience,
        numberId: c.numberId,
        sendFrom: c.sendFrom === "owner" ? "owner" : "number",
        ownerNumbers: c.ownerNumbers,
        ownerOnly: c.ownerOnly,
        startAt: c.startAt?.toISOString() ?? null,
        schedule: (c.schedule as Draft["schedule"]) ?? null,
      }
    : null;
  const d = await withActor(actorOf(user), async (tx) => ({
    templates: await tx
      .select({ id: s.messageTemplate.id, name: s.messageTemplate.name, bodyAr: s.messageTemplate.bodyAr, bodyEn: s.messageTemplate.bodyEn, attachmentName: s.messageTemplate.attachmentName, attachmentMime: s.messageTemplate.attachmentMime })
      .from(s.messageTemplate)
      .orderBy(asc(s.messageTemplate.name)),
    // Any linked number can send a campaign; promotion numbers come first.
    numbers: await tx
      .select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label, status: s.whatsappNumber.status, type: s.whatsappNumber.type })
      .from(s.whatsappNumber)
      .where(and(ne(s.whatsappNumber.status, "archive"), inArray(s.whatsappNumber.type, [...QR_TYPES])))
      .orderBy(sql`${s.whatsappNumber.type} <> 'promotion'`, asc(s.whatsappNumber.label)),
    hours: (await getCompanySettings(tx)).region.workingHours,
    tags: (await tx.select({ name: s.tag.name }).from(s.tag).orderBy(asc(s.tag.name))).map((x) => x.name),
    people: await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).where(eq(s.user.active, true)).orderBy(asc(s.user.name)),
    fields: (await contactFieldDefs(tx)).filter((f) => f.type !== "file"),
    limits: (await getCompanySettings(tx)).campaigns,
    myNumber: (await tx.select({ n: s.user.defaultNumberId }).from(s.user).where(eq(s.user.id, user.id)))[0]?.n ?? null,
    company: (await tx.select({ name: s.company.name }).from(s.company).where(sql`${s.company.id} = app.cid()`))[0]?.name ?? "",
  }));
  return (
    <div className="flex max-w-6xl flex-col gap-5 px-4 py-6 md:px-8">
      <div>
        <Link href="/campaigns" className="text-sm text-muted hover:text-brand">{t("title")}</Link>
        <h1 className="text-[22px] font-bold">{draft ? t("editDraft", { name: draft.name }) : t("new")}</h1>
      </div>
      {d.numbers.length === 0 && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {t("noNumber")} <Link href="/settings/numbers" className="underline">{t("addNumber")}</Link>
        </p>
      )}
      <CampaignBuilder
        templates={d.templates}
        numbers={d.numbers}
        myNumberId={d.myNumber}
        tags={d.tags}
        people={d.people}
        fields={d.fields.map((f) => ({ key: f.key, label: locale === "en" ? f.labelEn || f.labelAr : f.labelAr }))}
        limits={d.limits}
        company={d.company}
        preset={preset}
        draft={draft}
        companyDay={(() => {
          // Sending hours start as the company's own, kept inside 09:00–20:00: nobody gets promotions at night by default.
          const h = DAYS.map((day) => d.hours[day]).find((x) => x?.open);
          const from = h && h.from > "09:00" ? h.from : "09:00", to = h && h.to < "20:00" ? h.to : "20:00";
          return from < to ? { from, to } : { from: "09:00", to: "20:00" };
        })()}
        openMinutes={DAYS.map((day) => {
          const h = d.hours[day];
          if (!h?.open) return 0;
          const m = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
          return Math.max(0, m(h.to) - m(h.from));
        })}
      />
    </div>
  );
}
