import { SITE } from "@/app/site/content";
import { PAGES } from "@/app/site/pages";
import { fillBody, visible } from "@/lib/help";
import { CATEGORIES } from "@/lib/help/types";
import { getPlatformConfig } from "@/lib/platform/config";
import { getPlans, offerRunning } from "@/lib/platform/plans";
import { SITE_PAGES } from "@/lib/seo-paths";
import { indexable, siteAddress, siteUrl } from "@/lib/seo-urls";

/** The site in plain Markdown, for assistants that ask for /llms.txt. Same words as the pages; nothing said only here. */
export async function llmsText(full: boolean) {
  const cfg = await getPlatformConfig();
  if (!indexable(cfg)) return null;
  const app = siteUrl();
  const plans = await getPlans();
  const e = SITE.en, a = SITE.ar;
  const steps = e.story.flatMap((x) => ("h" in x ? [`- **${x.h}.** ${x.p}`] : []));
  const packages = (["basic", "pro", "full"] as const).map((k) => {
    const p = plans[k], on = offerRunning(p.pricing), m = (on ? p.pricing.offer.monthly : null) ?? p.pricing.monthly;
    return `- **${p.nameEn}** (${p.nameAr}): ${p.limits.numbers ?? "unlimited"} WhatsApp numbers, ${p.limits.users ?? "unlimited"} employees${m !== null ? `, ${m} ${p.pricing.currency} a month before VAT` : ", price on request"}`;
  });
  const by = [cfg.operator.legalNameEn || cfg.operator.legalNameAr, cfg.operator.country].filter(Boolean).join(", ");
  const contact = [cfg.general.supportEmail, cfg.general.supportPhone && `WhatsApp ${cfg.general.supportPhone}`].filter(Boolean).join(", ");
  const out = [
    `# DT-CRM`, ``, `> ${e.meta.description}`, `>`, `> ${a.meta.description}`, ``,
    ...(by ? [`Made by ${by}.`] : []), ...(contact ? [`Contact: ${contact}.`] : []), `Subscriptions are by request on the website; there is no online payment.`, ``,
    `## What it does`, ``, ...steps, ``, `## Packages`, ``, ...packages, ``,
    `## Questions`, ``, ...e.faq.items.flatMap((x) => [`### ${x.q}`, ``, x.a, ``]),
    `## Pages`, ``, `- [Website, Arabic](${siteAddress("/", "ar")})`, `- [Website, English](${siteAddress("/", "en")})`, ...SITE_PAGES.flatMap((p) => [`- [${PAGES.en[p].h1}](${siteAddress(p, "en")}): ${PAGES.en[p].meta.description}`, `- [${PAGES.ar[p].h1}](${siteAddress(p, "ar")})`]), `- [API reference](${app}/en/developers)`, ``,
  ];
  const list = visible(false);
  if (!full)
    return [...out, `## Help center`, ``, ...CATEGORIES.flatMap((c) => { const xs = list.filter((x) => x.category === c.key); return xs.length ? [`### ${c.en}`, ``, ...xs.map((x) => `- [${x.en.title}](${app}/en/help/${x.slug}): ${x.en.summary}`), ``] : []; }), `Arabic versions have the same addresses without /en. The full text of every article: ${app}/llms-full.txt`].join("\n");
  const abs = (md: string, pre: string) => md.replace(/\]\(help:([a-z0-9-]+)\)/g, `](${app}${pre}/help/$1)`).replace(/\]\(\//g, `](${app}/`).replace(/^! /gm, "> ").replace(/^#/gm, "###");
  return [...out, `## Help center`, ``, ...list.flatMap((x) => [`### ${x.en.title}`, ``, `${app}/en/help/${x.slug}`, ``, abs(fillBody(x.en.body, "en"), "/en"), ``]), `## مركز المساعدة`, ``, ...list.flatMap((x) => [`### ${x.ar.title}`, ``, `${app}/help/${x.slug}`, ``, abs(fillBody(x.ar.body, "ar"), ""), ``])].join("\n");
}
export const llmsAnswer = async (full: boolean) => {
  const t = await llmsText(full);
  return t ? new Response(t, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } }) : new Response("not found", { status: 404 });
};
