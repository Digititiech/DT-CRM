import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { langPrefix, publicMeta } from "@/lib/seo";
import { getPlatformConfig } from "@/lib/platform/config";
import { BrandMark, PlatformFooter } from "@/components/brand/brand";
import { LegalText } from "@/components/brand/legal-text";

export const dynamic = "force-dynamic";
const PAGES = ["privacy", "terms"] as const;

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const { page } = await params;
  if (!(PAGES as readonly string[]).includes(page)) return {};
  const t = await getTranslations("legal");
  return publicMeta(`/legal/${page}`, { title: t(page as "privacy"), description: t("metaDescription", { page: t(page as "privacy"), name: (await getPlatformConfig()).general.name }) });
}

/** Public privacy policy and terms of use, written by the platform admin in Platform → Settings. */
export default async function LegalPage({ params }: { params: Promise<{ page: string }> }) {
  const { page } = await params;
  if (!(PAGES as readonly string[]).includes(page)) notFound();
  const cfg = await getPlatformConfig();
  const locale = await getLocale();
  const t = await getTranslations("legal");
  const key = page as "privacy" | "terms";
  const ar = cfg.legal[`${key}Ar`], en = cfg.legal[`${key}En`];
  const text = locale === "en" ? en || ar : ar || en;
  if (!text) notFound();
  const updated = cfg.legal[`${key}Updated`];
  const o = cfg.operator;
  const owner = (locale === "en" ? o.legalNameEn : o.legalNameAr) || o.legalNameAr || o.legalNameEn;
  const pre = await langPrefix();
  const other = key === "privacy" ? "terms" : "privacy";
  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-gray-200">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-6 py-4">
          <Link href="/login"><BrandMark cfg={cfg} size={36} /></Link>
          <span className="text-sm font-semibold text-gray-700">{cfg.general.name}</span>
          {(cfg.legal[`${other}Ar`] || cfg.legal[`${other}En`]) && <Link href={`${pre}/legal/${other}`} className="ms-auto text-sm text-gray-600 hover:text-brand">{t(other)}</Link>}
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-[28px] font-bold">{t(key)}</h1>
        {updated && <p className="mt-1 text-sm text-gray-500">{t("updated", { date: new Date(`${updated}T12:00:00Z`).toLocaleDateString(locale === "en" ? "en-GB" : "ar-AE", { dateStyle: "long" }) })}</p>}
        <div className="mt-8"><LegalText text={text} /></div>
        {owner && (
          <section className="mt-12 rounded-xl border border-gray-200 bg-gray-50 p-5 text-sm leading-7 text-gray-700">
            <div className="font-semibold text-gray-900">{t("operator")}</div>
            <div>{owner}</div>
            {o.licenseNo && <div>{t("license")}: <span dir="ltr">{o.licenseNo}</span></div>}
            {o.trn && <div>{t("trn")}: <span dir="ltr">{o.trn}</span></div>}
            {(o.address || o.country) && <div>{[o.address, o.country].filter(Boolean).join("، ")}</div>}
            {o.email && <div><a href={`mailto:${o.email}`} dir="ltr" className="text-brand">{o.email}</a></div>}
            {o.phone && <div dir="ltr" className="text-start">{o.phone}</div>}
          </section>
        )}
      </main>
      <PlatformFooter className="border-t border-gray-200" />
    </div>
  );
}
