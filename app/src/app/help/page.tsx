import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { langPrefix, publicMeta } from "@/lib/seo";
import { articleFor, isLang, searchDocs, visible } from "@/lib/help";
import { CATEGORIES } from "@/lib/help/types";
import { Icon, type IconName } from "@/components/icons";
import { HelpContact, HelpFrame, helpLabels } from "@/components/help/help-frame";
import { HelpSearch } from "@/components/help/help-search";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("help");
  return publicMeta("/help", { title: t("title"), description: t("lead") });
}

/** Public help center. ?from=/some/page opens the article about that page; ?q= starts with a search. */
export default async function Help({ searchParams }: { searchParams: Promise<{ from?: string | string[]; q?: string | string[] }> }) {
  const sp = await searchParams;
  const user = await getSessionUser().catch(() => null);
  const platform = !!user?.platformRole;
  if (typeof sp.from === "string") {
    const slug = articleFor(sp.from, platform);
    redirect(`${await langPrefix()}/help${slug ? `/${slug}` : ""}`);
  }
  const l = await getLocale();
  const lang = isLang(l) ? l : "ar";
  const t = await getTranslations("help");
  const pre = await langPrefix();
  const list = visible(platform);
  const cats = CATEGORIES.map((c) => ({ ...c, items: list.filter((a) => a.category === c.key) })).filter((c) => c.items.length);
  return (
    <HelpFrame signedIn={!!user} path="/help">
      <div className="mx-auto max-w-2xl pt-10 md:pt-16">
        <h1 className="text-3xl font-bold leading-snug md:text-4xl">{t("heading")}</h1>
        <p className="mb-6 mt-2 text-gray-600">{t("lead")}</p>
      </div>
      <HelpSearch big pre={pre} lang={lang} labels={await helpLabels()} docs={searchDocs(lang, platform)} initial={typeof sp.q === "string" ? sp.q.slice(0, 100) : ""}>
      <div className="mt-12 grid gap-x-10 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
        {cats.map((c) => (
          <section key={c.key} id={c.key} aria-labelledby={`c-${c.key}`} className="scroll-mt-24">
            <h2 id={`c-${c.key}`} className="flex items-center gap-2.5 border-b border-gray-200 pb-2 text-lg font-bold">
              <span className="text-brand"><Icon name={c.icon as IconName} size={20} /></span>
              {c[lang]}
            </h2>
            <ul className="mt-1.5">
              {c.items.map((a) => (
                <li key={a.slug}>
                  <Link href={`${pre}/help/${a.slug}`} className="-mx-2 flex min-h-11 items-center rounded-lg px-2 py-1.5 leading-6 text-gray-700 hover:bg-brand-soft hover:text-brand-dark">{a[lang].title}</Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      </HelpSearch>
      <HelpContact />
    </HelpFrame>
  );
}
