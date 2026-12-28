import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { BrandMark, PlatformFooter } from "@/components/brand/brand";
import { getPlatformConfig } from "@/lib/platform/config";
import { langPrefix } from "@/lib/seo";
import { inLang } from "@/lib/seo-paths";
import { LangLink } from "./lang-link";
import { HelpSearch } from "./help-search";

export async function helpLabels() {
  const t = await getTranslations("help");
  return { search: t("search"), clear: t("clear"), none: t("none"), noneHint: t("noneHint"), loading: t("loading"), failed: t("failed"), found: t.raw("found") as string };
}

/** The bar and footer every help page shares. The search moves into the bar on articles. */
export async function HelpFrame({ signedIn, searchInBar = false, path, children }: { signedIn: boolean; searchInBar?: boolean; path: string; children: React.ReactNode }) {
  const cfg = await getPlatformConfig();
  const t = await getTranslations("help");
  const tn = await getTranslations("nav");
  const locale = await getLocale();
  const pre = await langPrefix();
  const other = locale === "en" ? "ar" : "en";
  return (
    <div className="flex min-h-screen flex-col bg-white text-gray-900">
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 md:gap-x-4 md:py-3 md:px-6">
          <Link href={`${pre}/help`} className="flex min-w-0 items-center gap-2.5 max-sm:[&_img]:max-w-14">
            <BrandMark cfg={cfg} size={32} />
            <span className="whitespace-nowrap font-semibold">{t("title")}</span>
          </Link>
          {searchInBar && <div className="order-last w-full md:order-none md:ms-6 md:w-auto md:max-w-md md:flex-1"><HelpSearch pre={pre} lang={locale} labels={await helpLabels()} /></div>}
          <span className="flex-1" />
          <LangLink to={inLang(path, other)} lang={other}>{tn("language")}</LangLink>
          <Link href={signedIn ? "/" : "/login"} className="flex min-h-10 items-center whitespace-nowrap text-sm font-semibold text-brand">{t(signedIn ? "backToApp" : "signIn")}</Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 md:px-6">{children}</main>
      <PlatformFooter className="mt-16 border-t border-gray-200" />
    </div>
  );
}

/** Where to turn when the help did not answer. */
export async function HelpContact() {
  const g = (await getPlatformConfig()).general;
  const t = await getTranslations("help");
  if (!g.supportEmail && !g.supportPhone) return null;
  const btn = "inline-flex min-h-11 items-center rounded-xl border border-gray-300 px-4 text-sm font-semibold text-gray-900 hover:border-brand hover:text-brand";
  return (
    <section id="support" className="mt-12 border-t border-gray-200 pt-6">
      <h2 className="font-semibold">{t("contactTitle")}</h2>
      <p className="mt-1 text-sm leading-6 text-gray-600">{t("contactBody")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {g.supportPhone && <a href={`https://wa.me/${g.supportPhone.replace(/\D/g, "")}`} className={btn}>{t("contactWhatsapp")}</a>}
        {g.supportEmail && <a href={`mailto:${g.supportEmail}`} className={btn}>{t("contactEmail")}</a>}
      </div>
    </section>
  );
}
