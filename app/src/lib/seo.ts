import type { Metadata } from "next";
import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { getPlatformConfig, type PlatformConfig } from "@/lib/platform/config";
import { inLang, LANG_HEADER } from "@/lib/seo-paths";

export const siteUrl = () => (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
/** Only the real site is offered to search engines, and only while the platform admin leaves it on. */
export const indexable = (cfg: Pick<PlatformConfig, "seo">) => cfg.seo.index && /^https:\/\/(?!localhost|127\.)/.test(siteUrl());
/** "/en" on pages opened at an English address, so their links stay in English. */
export const langPrefix = async () => ((await headers()).get(LANG_HEADER) === "en" ? "/en" : "");

/** The product's own title and description: the platform admin's words, or the ready ones. */
export async function siteWords(lang: "ar" | "en", cfg: PlatformConfig) {
  const t = await getTranslations({ locale: lang, namespace: "seo" });
  const en = lang === "en";
  return { title: (en ? cfg.seo.titleEn : cfg.seo.titleAr) || t("title", { name: cfg.general.name }), description: (en ? cfg.seo.descEn : cfg.seo.descAr) || t("description") };
}

/** Everything a public page tells search engines and link previews. `path` is the Arabic address. */
export async function publicMeta(path: string, page: { title?: string; description?: string; article?: boolean } = {}): Promise<Metadata> {
  const cfg = await getPlatformConfig();
  const lang = (await getLocale()) === "en" ? "en" : "ar";
  const words = await siteWords(lang, cfg);
  const title = page.title ? `${page.title} | ${cfg.general.name}` : words.title;
  const description = page.description ?? words.description;
  const on = indexable(cfg);
  const image = { url: `/og/${lang}.png?v=${encodeURIComponent(cfg.brand.logo ?? "0")}`, width: 1200, height: 630, alt: words.title };
  return {
    title,
    description,
    robots: on ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } } : { index: false, follow: false },
    alternates: { canonical: inLang(path, lang), languages: { ar: path, en: inLang(path, "en"), "x-default": path } },
    openGraph: { type: page.article ? "article" : "website", siteName: cfg.general.name, title, description, url: inLang(path, lang), locale: lang === "en" ? "en_US" : "ar_AE", alternateLocale: lang === "en" ? "ar_AE" : "en_US", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

/* ---------------- structured data (schema.org) ---------------- */

const abs = (p: string) => `${siteUrl()}${p}`;
export function organization(cfg: PlatformConfig) {
  const o = cfg.operator;
  const legal = o.legalNameEn || o.legalNameAr;
  const phone = cfg.general.supportPhone || o.phone;
  const email = cfg.general.supportEmail || o.email;
  return {
    "@type": "Organization", "@id": abs("/#organization"), name: cfg.general.name, url: cfg.general.website || siteUrl(), logo: abs("/brand-icon/512.png"),
    ...(legal ? { legalName: legal } : {}),
    ...(o.legalNameAr && o.legalNameAr !== legal ? { alternateName: o.legalNameAr } : {}),
    ...(o.address || o.country ? { address: { "@type": "PostalAddress", ...(o.address ? { streetAddress: o.address } : {}), ...(o.country ? { addressCountry: o.country } : {}) } } : {}),
    ...(phone || email ? { contactPoint: { "@type": "ContactPoint", contactType: "customer support", ...(phone ? { telephone: phone } : {}), ...(email ? { email } : {}), availableLanguage: ["ar", "en"] } } : {}),
  };
}
export async function siteGraph(cfg: PlatformConfig, lang: "ar" | "en") {
  const w = await siteWords(lang, cfg);
  const publisher = { "@id": abs("/#organization") };
  return {
    "@context": "https://schema.org",
    "@graph": [
      organization(cfg),
      { "@type": "WebSite", "@id": abs("/#website"), name: cfg.general.name, alternateName: "DT-CRM", url: siteUrl(), inLanguage: ["ar", "en"], publisher },
      { "@type": "SoftwareApplication", name: cfg.general.name === "DT-CRM" ? "DT-CRM" : `${cfg.general.name} DT-CRM`, url: abs(inLang("/login", lang)), description: w.description, applicationCategory: "BusinessApplication", operatingSystem: "Web, Android, iOS", inLanguage: ["ar", "en"], image: abs(`/og/${lang}.png`), publisher },
    ],
  };
}
export function articleGraph(cfg: PlatformConfig, lang: "ar" | "en", a: { slug: string; title: string; summary: string; category: string; help: string }) {
  const url = abs(inLang(`/help/${a.slug}`, lang));
  const home = abs(inLang("/help", lang));
  return {
    "@context": "https://schema.org",
    "@graph": [
      organization(cfg),
      { "@type": "TechArticle", headline: a.title, description: a.summary, inLanguage: lang, url, mainEntityOfPage: url, articleSection: a.category, image: abs(`/og/${lang}.png`), author: { "@id": abs("/#organization") }, publisher: { "@id": abs("/#organization") } },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: a.help, item: home }, { "@type": "ListItem", position: 2, name: a.title, item: url }] },
    ],
  };
}
