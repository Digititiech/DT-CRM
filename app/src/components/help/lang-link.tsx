"use client";

/** The same page in the other language, at its own address (which search engines follow). Remembers the choice. */
export function LangLink({ to, lang, children }: { to: string; lang: string; children: React.ReactNode }) {
  return (
    // A full load on purpose: the page's language and direction live in the root layout.
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a href={to} hrefLang={lang} onClick={() => { document.cookie = `locale=${lang}; path=/; max-age=31536000; samesite=lax`; }} className="flex min-h-10 items-center px-1 text-sm text-gray-600 hover:text-gray-900">
      {children}
    </a>
  );
}
