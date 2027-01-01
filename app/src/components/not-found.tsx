import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { HelpFrame, helpLabels } from "@/components/help/help-frame";
import { HelpSearch } from "@/components/help/help-search";
import { getSessionUser } from "@/lib/auth";
import { isLang, searchDocs, visible } from "@/lib/help";
import { CATEGORIES } from "@/lib/help/types";
import { langPrefix } from "@/lib/seo";

/** An address that leads nowhere: say so in the reader's language, then offer a search and the whole index (order of 2027-01-02, item 4). */
export async function NotFoundHelp({ article = false }: { article?: boolean }) {
  const user = await getSessionUser().catch(() => null);
  const platform = !!user?.platformRole;
  const l = await getLocale();
  const lang = isLang(l) ? l : "ar";
  const t = await getTranslations("notFound");
  const pre = await langPrefix();
  const list = visible(platform);
  return (
    <HelpFrame signedIn={!!user} path="/help">
      <div className="mx-auto max-w-2xl pt-10 md:pt-16">
        <h1 className="text-3xl font-bold leading-snug">{t(article ? "article" : "title")}</h1>
        <p className="mb-6 mt-2 text-gray-600">{t(article ? "articleBody" : "body")}</p>
      </div>
      <HelpSearch big pre={pre} lang={lang} labels={await helpLabels()} docs={searchDocs(lang, platform)}>
        <div className="mx-auto mt-6 max-w-2xl">
          <div className="flex flex-wrap gap-3">
            <Link href={user ? "/" : "/login"} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 text-sm font-semibold text-brand-ink">{t("home")}</Link>
            <Link href={`${pre}/help`} className="inline-flex min-h-11 items-center rounded-xl border border-gray-300 px-4 text-sm font-semibold text-gray-900">{t("help")}</Link>
          </div>
          <h2 className="mt-10 text-lg font-bold">{t("index")}</h2>
          {CATEGORIES.map((c) => ({ c, items: list.filter((a) => a.category === c.key) })).filter((x) => x.items.length).map(({ c, items }) => (
            <details key={c.key} className="border-b border-gray-200">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{c[lang]} ({items.length})</summary>
              <ul className="pb-3">
                {items.map((a) => <li key={a.slug}><Link href={`${pre}/help/${a.slug}`} className="flex min-h-10 items-center leading-6 text-brand">{a[lang].title}</Link></li>)}
              </ul>
            </details>
          ))}
        </div>
      </HelpSearch>
    </HelpFrame>
  );
}

/** The same message alone: inside the program, and for a company's own customers, who have no use for our help center. */
export async function NotFoundPlain({ home }: { home?: string }) {
  const t = await getTranslations("notFound");
  return (
    <div className="mx-auto flex max-w-md flex-col items-start gap-3 px-4 py-16">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="text-muted">{t("body")}</p>
      {home && (
        <div className="mt-2 flex flex-wrap gap-3">
          <Link href={home} className="inline-flex min-h-11 items-center rounded-xl bg-brand px-4 text-sm font-semibold text-brand-ink">{t("home")}</Link>
          <Link href="/help" className="inline-flex min-h-11 items-center rounded-xl border border-line px-4 text-sm font-semibold text-foreground">{t("help")}</Link>
        </div>
      )}
    </div>
  );
}
