import type { Metadata } from "next";
import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { getPlatformConfig, type PlatformConfig } from "@/lib/platform/config";
import { inLang, LANG_HEADER } from "@/lib/seo-paths";
import { indexable, marketingUrl, siteAddress, siteUrl } from "@/lib/seo-urls";

export { indexable, siteUrl };

export const appUrl = () => siteUrl();
/** Which of the two addresses this request came to: the program's or the sales page's. */
export async function hostOrigin(): Promise<{ which: "app" | "site"; origin: string }> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return marketingUrl() && host === new URL(marketingUrl()).host ? { which: "site", origin: marketingUrl() } : { which: "app", origin: siteUrl() };
}
/** "/en" on pages opened at an English address, so their links stay in English. */
export const langPrefix = async () => ((await headers()).get(LANG_HEADER) === "en" ? "/en" : "");

/** The product's own title and description: the platform admin's words, or the ready ones. */
export async function siteWords(lang: "ar" | "en", cfg: PlatformConfig) {
  const t = await getTranslations({ locale: lang, namespace: "seo" });
  const en = lang === "en";
  return { title: (en ? cfg.seo.titleEn : cfg.seo.titleAr) || t("title", { name: cfg.general.name }), description: (en ? cfg.seo.descEn : cfg.seo.descAr) || t("description") };
}

/** Everything a public page tells search engines and link previews. `path` is the Arabic address. */
export async function publicMeta(path: string, page: { title?: string; description?: string; article?: boolean; site?: boolean } = {}): Promise<Metadata> {
  const cfg = await getPlatformConfig();
  const lang = (await getLocale()) === "en" ? "en" : "ar";
  const words = await siteWords(lang, cfg);
  // The sales page lives on its own address; everything else on the program's.
  const at = (p: string, l: string) => (page.site ? siteAddress(p, l) : inLang(p, l));
  const title = page.title ? `${page.title} | ${cfg.general.name}` : words.title;
  const description = page.description ?? words.description;
  const on = indexable(cfg);
  const image = { url: `${page.site ? marketingUrl() || siteUrl() : siteUrl()}/og/${page.site ? "site-" : ""}${lang}.png?v=${encodeURIComponent(cfg.brand.logo ?? "0")}`, width: 1200, height: 630, alt: words.title };
  return {
    title,
    description,
    robots: on ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } } : { index: false, follow: false },
    alternates: { canonical: at(path, lang), languages: { ar: at(path, "ar"), en: at(path, "en"), "x-default": at(path, "ar") } },
    openGraph: { type: page.article ? "article" : "website", siteName: cfg.general.name, title, description, url: at(path, lang), locale: lang === "en" ? "en_US" : "ar_AE", alternateLocale: lang === "en" ? "ar_AE" : "en_US", images: [image] },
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
    "@type": "Organization", "@id": abs("/#organization"), name: cfg.general.name, url: marketingUrl() || cfg.general.website || siteUrl(), logo: abs("/brand-icon/512.png"),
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
/** The sales page: what the product is, what it costs (only when priced) and the questions written on the page itself. */
export function salesGraph(cfg: PlatformConfig, lang: "ar" | "en", v: { title: string; description: string; faq: { q: string; a: string }[]; offers: { name: string; monthly: number | null; currency: string }[] }) {
  const home = marketingUrl() || siteUrl();
  const publisher = { "@id": abs("/#organization") };
  const offers = v.offers.filter((o) => o.monthly !== null);
  return {
    "@context": "https://schema.org",
    "@graph": [
      organization(cfg),
      { "@type": "WebSite", "@id": `${home}/#website`, name: cfg.general.name, alternateName: "DT-CRM", url: `${home}/`, inLanguage: ["ar", "en"], publisher },
      {
        "@type": "SoftwareApplication", "@id": `${home}/#software`, name: "DT-CRM", url: `${home}${lang === "en" ? "/en" : "/"}`, description: v.description, applicationCategory: "BusinessApplication", applicationSubCategory: "CRM", operatingSystem: "Web, Android, iOS", inLanguage: ["ar", "en"], image: `${home}/og/site-${lang}.png`, publisher,
        ...(offers.length ? { offers: offers.map((o) => ({ "@type": "Offer", name: o.name, price: o.monthly, priceCurrency: o.currency, priceSpecification: { "@type": "UnitPriceSpecification", price: o.monthly, priceCurrency: o.currency, unitCode: "MON", valueAddedTaxIncluded: false } })) } : {}),
      },
      { "@type": "FAQPage", "@id": `${home}${lang === "en" ? "/en" : "/"}#questions`, inLanguage: lang, mainEntity: v.faq.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })) },
    ],
  };
}
/** A page of the sales site beside its home: what it is, where it sits, and its own questions when it has them. */
export function sitePageGraph(cfg: PlatformConfig, lang: "ar" | "en", v: { path: string; title: string; description: string; name: string; faq?: { q: string; a: string }[] }) {
  const url = siteAddress(v.path, lang), home = siteAddress("/", lang);
  return {
    "@context": "https://schema.org",
    "@graph": [
      organization(cfg),
      { "@type": "WebPage", "@id": `${url}#page`, url, name: v.title, description: v.description, inLanguage: lang, isPartOf: { "@id": `${marketingUrl() || siteUrl()}/#website` }, publisher: { "@id": abs("/#organization") } },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: cfg.general.name, item: home }, { "@type": "ListItem", position: 2, name: v.name, item: url }] },
      ...(v.faq ? [{ "@type": "FAQPage", "@id": `${url}#questions`, inLanguage: lang, mainEntity: v.faq.map((x) => ({ "@type": "Question", name: x.q, acceptedAnswer: { "@type": "Answer", text: x.a } })) }] : []),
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
