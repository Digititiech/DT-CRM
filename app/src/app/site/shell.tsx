import "@fontsource/lalezar/400.css";
import "./site.css";
import { permanentRedirect, redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { BrandMark } from "@/components/brand/brand";
import { articleBy } from "@/lib/help";
import { getPlatformConfig } from "@/lib/platform/config";
import { getPlans } from "@/lib/platform/plans";
import { appUrl, hostOrigin } from "@/lib/seo";
import { inLang, SITE_PAGES, sitePath, type SitePage } from "@/lib/seo-paths";
import { marketingUrl, siteAddress } from "@/lib/seo-urls";
import { READ_NEXT, SITE } from "./content";
import { PAGES } from "./pages";
import { RequestForm } from "./request-form";

const SOLD = ["basic", "pro", "full"] as const;
export const langNow = async (): Promise<"ar" | "en"> => ((await getLocale()) === "en" ? "en" : "ar");

/** What every page of the sales site needs. One address only: opened on the program's, a page sends people to its own. */
export async function siteData(path: "/" | SitePage) {
  const lang = await langNow();
  if (marketingUrl() && (await hostOrigin()).which === "app") (path === "/" ? redirect : permanentRedirect)(siteAddress(path, lang));
  const [cfg, plans] = await Promise.all([getPlatformConfig(), getPlans()]);
  const app = appUrl();
  const phone = cfg.general.supportPhone.replace(/\D/g, "");
  return {
    path, lang, cfg, w: SITE[lang],
    sold: SOLD.map((k) => ({ key: k, ...plans[k], name: lang === "en" ? plans[k].nameEn : plans[k].nameAr })),
    to: (p: string) => `${app}${inLang(p, lang)}`,
    whatsapp: phone ? `https://wa.me/${phone}` : null,
    hasPrivacy: !!(cfg.legal.privacyAr || cfg.legal.privacyEn), hasTerms: !!(cfg.legal.termsAr || cfg.legal.termsEn),
  };
}
export type SiteData = Awaited<ReturnType<typeof siteData>>;

/** The top bar, the page, the request form and the foot: the same on every page of the sales site. */
export function SiteFrame({ data, children }: { data: SiteData; children: React.ReactNode }) {
  const { path, lang, cfg, w, sold, to, whatsapp, hasPrivacy, hasTerms } = data;
  const owner = (lang === "en" ? cfg.operator.legalNameEn : cfg.operator.legalNameAr) || cfg.operator.legalNameAr || cfg.general.name;
  return (
    <div className="st" lang={lang} dir={lang === "en" ? "ltr" : "rtl"}>
      <header className="st-top">
        <a href={sitePath("/", lang)} aria-label={cfg.general.name} className="st-logo"><BrandMark cfg={cfg} size={38} /></a>
        <nav>
          {SITE_PAGES.map((p) => <a key={p} href={sitePath(p, lang)} aria-current={p === path ? "page" : undefined}>{PAGES[lang][p].nav}</a>)}
          <a href={path === "/" ? "#questions" : `${sitePath("/", lang)}#questions`} className="wide">{w.nav.questions}</a>
          <a href={to("/help")} className="wide">{w.nav.help}</a>
          <a href={sitePath(path, lang === "en" ? "ar" : "en")} hrefLang={lang === "en" ? "ar" : "en"} lang={lang === "en" ? "ar" : "en"}>{w.nav.lang}</a>
          <a href={to("/login")}>{w.nav.signIn}</a>
        </nav>
      </header>

      <main>
        {children}

        <section id="request" className="st-ask">
          <div>
            <h2>{w.form.h}</h2>
            <p>{w.form.p}</p>
          </div>
          <RequestForm t={w.form} plans={sold.map((p) => ({ key: p.key, name: p.name }))} lang={lang} whatsapp={whatsapp} privacy={hasPrivacy ? to("/legal/privacy") : null} />
        </section>
      </main>

      <footer className="st-foot">
        <div>
          <b>{w.foot.site}</b>
          <ul>
            <li><a href={sitePath("/", lang)}>{w.foot.home}</a></li>
            {SITE_PAGES.map((p) => <li key={p}><a href={sitePath(p, lang)}>{PAGES[lang][p].nav}</a></li>)}
          </ul>
        </div>
        <div>
          <b>{w.foot.help}</b>
          <ul>{READ_NEXT.map((slug) => articleBy(slug, false)).filter((a) => !!a).map((a) => <li key={a.slug}><a href={to(`/help/${a.slug}`)}>{a[lang].title}</a></li>)}</ul>
        </div>
        <div>
          <b>{owner}</b>
          <ul>
            {cfg.general.supportEmail && <li><a href={`mailto:${cfg.general.supportEmail}`} dir="ltr">{cfg.general.supportEmail}</a></li>}
            {whatsapp && <li><a href={whatsapp} dir="ltr">{cfg.general.supportPhone}</a></li>}
            {hasPrivacy && <li><a href={to("/legal/privacy")}>{lang === "en" ? "Privacy policy" : "سياسة الخصوصية"}</a></li>}
            {hasTerms && <li><a href={to("/legal/terms")}>{lang === "en" ? "Terms" : "الشروط والأحكام"}</a></li>}
          </ul>
        </div>
      </footer>
    </div>
  );
}
