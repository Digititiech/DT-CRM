import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { getPlatformConfig } from "@/lib/platform/config";
import { articleGraph, langPrefix, publicMeta } from "@/lib/seo";
import { JsonLd } from "@/components/json-ld";
import { articleBy, fillBody, headingsOf, isLang, visible } from "@/lib/help";
import { CATEGORIES } from "@/lib/help/types";
import { mayOpen } from "@/lib/help/may-open";
import { ArticleBody } from "@/components/help/article-body";
import { HelpContact, HelpFrame } from "@/components/help/help-frame";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

async function load(params: Props["params"]) {
  const { slug } = await params;
  const user = await getSessionUser().catch(() => null);
  const platform = !!user?.platformRole;
  const l = await getLocale();
  return { user, platform, lang: isLang(l) ? l : ("ar" as const), article: articleBy(slug, platform) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { article, lang } = await load(params);
  if (!article) return {};
  // Articles for the platform's own team stay out of search engines.
  if (article.platform) return { title: article[lang].title };
  return publicMeta(`/help/${article.slug}`, { title: article[lang].title, description: article[lang].summary, article: true });
}

export default async function HelpArticle({ params }: Props) {
  const { user, platform, lang, article } = await load(params);
  if (!article) notFound();
  const t = await getTranslations("help");
  const a = article[lang];
  const body = fillBody(a.body, lang);
  const heads = headingsOf(body);
  const cat = CATEGORIES.find((c) => c.key === article.category)!;
  const siblings = visible(platform).filter((x) => x.category === article.category);
  const related = (article.related ?? []).map((s) => articleBy(s, platform)).filter((x) => !!x);
  const page = article.pages?.[0];
  const pre = await langPrefix();
  const side = (on: boolean) => `block rounded-lg px-3 py-1.5 leading-6 ${on ? "bg-brand-soft font-semibold text-brand-dark" : "text-gray-600 hover:text-gray-900"}`;
  return (
    <HelpFrame signedIn={!!user} searchInBar path={`/help/${article.slug}`}>
      {!article.platform && <JsonLd data={articleGraph(await getPlatformConfig(), lang, { slug: article.slug, title: a.title, summary: a.summary, category: cat[lang], help: t("title") })} />}
      <div className="flex gap-12 pt-6 md:pt-10">
        <nav aria-label={cat[lang]} className="sticky top-24 hidden max-h-[calc(100vh-7rem)] w-60 shrink-0 self-start overflow-y-auto text-sm lg:block">
          <p className="mb-2 px-3 font-bold">{cat[lang]}</p>
          <ul className="space-y-0.5">
            {siblings.map((x) => (
              <li key={x.slug}><Link href={`${pre}/help/${x.slug}`} aria-current={x.slug === article.slug ? "page" : undefined} className={side(x.slug === article.slug)}>{x[lang].title}</Link></li>
            ))}
          </ul>
          <Link href={`${pre}/help`} className="mt-4 block px-3 text-brand">{t("allTopics")}</Link>
        </nav>
        <article className="min-w-0 max-w-[44rem] flex-1">
          <nav aria-label={t("path")} className="text-sm text-gray-600">
            <Link href={`${pre}/help`} className="hover:text-brand">{t("title")}</Link> <span aria-hidden>›</span> <Link href={`${pre}/help#${cat.key}`} className="hover:text-brand">{cat[lang]}</Link>
          </nav>
          <h1 className="mt-3 text-[1.75rem] font-bold leading-snug md:text-[2rem]">{a.title}</h1>
          <p className="mt-2 text-lg leading-8 text-gray-600">{a.summary}</p>
          {user && page && !mayOpen(user, page) && <p className="mt-4 text-sm text-gray-600">{t("notYours")}</p>}
          {user && page && mayOpen(user, page) && (
            <Link href={page} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-brand px-4 text-sm font-semibold text-brand-ink hover:bg-brand-dark">{t("openPage")}</Link>
          )}
          {heads.length > 3 && (
            <details className="mt-6 rounded-xl border border-gray-200 px-4 py-3">
              <summary className="cursor-pointer text-sm font-semibold">{t("onThisPage")}</summary>
              <ul className="mt-2 space-y-1">
                {heads.map((h) => <li key={h.id}><a href={`#${h.id}`} className="block py-1.5 text-brand">{h.text}</a></li>)}
              </ul>
            </details>
          )}
          <div className="mt-6"><ArticleBody text={body} pre={pre} lang={lang} /></div>
          {related.length > 0 && (
            <section className="mt-12">
              <h2 className="font-semibold">{t("related")}</h2>
              <ul className="mt-2 divide-y divide-gray-200 border-y border-gray-200">
                {related.map((r) => (
                  <li key={r.slug}>
                    <Link href={`${pre}/help/${r.slug}`} className="block py-3 hover:text-brand">
                      <span className="font-semibold">{r[lang].title}</span>
                      <span className="block text-sm leading-6 text-gray-600">{r[lang].summary}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <HelpContact />
        </article>
      </div>
    </HelpFrame>
  );
}
