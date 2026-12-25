import Link from "next/link";
import { redirect } from "next/navigation";
import { asc, eq, ne, sql } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { DAYS, getCompanySettings } from "@/lib/settings/company";
import { contactFieldDefs } from "@/lib/contacts/fields-admin";
import { CampaignBuilder } from "./builder";

/** The campaign builder page. */
export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ ids?: string; filter?: string }> }) {
  const sp = await searchParams;
  const ids = (sp.ids ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 5000);
  const preset = ids.length ? { contactIds: ids } : sp.filter !== undefined ? { contactQuery: sp.filter } : null;
  const user = await requireFeature("campaigns");
  if (!abilities(user).can("campaigns", "write") || user.role === "agent") redirect("/campaigns");
  const t = await getTranslations("campaigns");
  const locale = await getLocale();
  const d = await withActor(actorOf(user), async (tx) => ({
    templates: await tx
      .select({ id: s.messageTemplate.id, name: s.messageTemplate.name, bodyAr: s.messageTemplate.bodyAr, bodyEn: s.messageTemplate.bodyEn, attachmentName: s.messageTemplate.attachmentName, attachmentMime: s.messageTemplate.attachmentMime })
      .from(s.messageTemplate)
      .orderBy(asc(s.messageTemplate.name)),
    // Any linked number can send a campaign; promotion numbers come first.
    numbers: await tx
      .select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label, status: s.whatsappNumber.status, type: s.whatsappNumber.type })
      .from(s.whatsappNumber)
      .where(ne(s.whatsappNumber.status, "archive"))
      .orderBy(sql`${s.whatsappNumber.type} <> 'promotion'`, asc(s.whatsappNumber.label)),
    hours: (await getCompanySettings(tx)).region.workingHours,
    tags: (await tx.select({ name: s.tag.name }).from(s.tag).orderBy(asc(s.tag.name))).map((x) => x.name),
    people: await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).where(eq(s.user.active, true)).orderBy(asc(s.user.name)),
    fields: (await contactFieldDefs(tx)).filter((f) => f.type !== "file"),
    limits: (await getCompanySettings(tx)).campaigns,
    company: (await tx.select({ name: s.company.name }).from(s.company).where(sql`${s.company.id} = app.cid()`))[0]?.name ?? "",
  }));
  return (
    <div className="flex max-w-6xl flex-col gap-5 px-4 py-6 md:px-8">
      <div>
        <Link href="/campaigns" className="text-sm text-muted hover:text-brand">{t("title")}</Link>
        <h1 className="text-[22px] font-bold">{t("new")}</h1>
      </div>
      {d.numbers.length === 0 && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {t("noNumber")} <Link href="/settings/numbers" className="underline">{t("addNumber")}</Link>
        </p>
      )}
      <CampaignBuilder
        templates={d.templates}
        numbers={d.numbers}
        tags={d.tags}
        people={d.people}
        fields={d.fields.map((f) => ({ key: f.key, label: locale === "en" ? f.labelEn || f.labelAr : f.labelAr }))}
        limits={d.limits}
        company={d.company}
        preset={preset}
        companyDay={(() => {
          const h = DAYS.map((day) => d.hours[day]).find((x) => x?.open);
          return h ? { from: h.from, to: h.to } : undefined;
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
