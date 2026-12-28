"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { buildIndex, highlight, search, type SearchDoc } from "@/lib/help/search";

type Labels = { search: string; clear: string; none: string; noneHint: string; loading: string; failed: string; found: string };

/**
 * The help center's search box: answers as you type, "/" jumps to it, arrows and Enter pick.
 * The help page hands over `docs`, so nothing is asked of the server; articles fetch them on first use.
 * `children` (the list of categories) gives way to the matching articles while there is a search.
 */
export function HelpSearch({ pre = "", lang, labels, initial = "", big = false, docs: ready, children }: { pre?: string; lang: string; labels: Labels; initial?: string; big?: boolean; docs?: SearchDoc[]; children?: React.ReactNode }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState(initial);
  const [docs, setDocs] = useState<SearchDoc[] | null>(ready ?? null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const asked = useRef(!!ready);

  const load = () => {
    if (asked.current) return;
    asked.current = true;
    setFailed(false);
    fetch(`/help/search?lang=${lang}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setDocs)
      .catch(() => {
        asked.current = false;
        setFailed(true);
      });
  };
  useEffect(() => {
    if (initial) load();
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable;
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const index = useMemo(() => (docs ? buildIndex(docs) : null), [docs]);
  const hits = useMemo(() => (index && q.trim() ? search(index, q) : []), [index, q]);
  const href = (h: { slug: string; sectionId: string }) => `${pre}/help/${h.slug}${h.sectionId ? `#${h.sectionId}` : ""}`;
  const showing = !!q.trim();
  const marked = (text: string) => highlight(text, q).map((p, i) => (p.hit ? <mark key={i} className="rounded-sm bg-brand-tint text-inherit">{p.text}</mark> : p.text));

  const results = showing && (
    <div className={big ? "mt-6" : "absolute inset-x-0 top-full z-30 mt-2 max-h-[70vh] overflow-y-auto rounded-xl border border-gray-200 bg-white p-2 shadow-xl"}>
      <p role="status" className="sr-only">{index ? labels.found.replace("{n}", String(hits.length)) : labels.loading}</p>
      {failed ? (
        <p className="p-3 text-sm text-red-800">
          {labels.failed} <button type="button" onClick={load} className="font-semibold underline">↻</button>
        </p>
      ) : !index ? (
        <p className="p-3 text-sm text-gray-600">{labels.loading}</p>
      ) : hits.length === 0 ? (
        <div className="p-3">
          <p className="font-semibold">{labels.none}</p>
          <a href="#support" className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-brand">{labels.noneHint}</a>
        </div>
      ) : (
        <ul id="help-results" className={big ? "divide-y divide-gray-200 border-y border-gray-200" : ""}>
          {hits.map((h, i) => (
            <li key={h.slug}>
              <Link href={href(h)} onClick={() => !big && setQ("")} className={`block rounded-lg px-3 py-3 hover:bg-brand-soft ${i === at ? "bg-brand-soft" : ""}`}>
                <span className="font-semibold text-gray-900">{marked(h.title)}</span>
                {h.heading && <span className="text-gray-700"> › {marked(h.heading)}</span>}
                <span className="mt-0.5 block text-sm leading-6 text-gray-600">{marked(h.snippet)}</span>
                <span className="text-xs text-gray-500">{h.category}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <>
      <div className={`relative ${big ? "mx-auto max-w-2xl" : ""}`} role="search">
        <span className="pointer-events-none absolute inset-y-0 start-3.5 flex items-center text-gray-500"><Icon name="search" size={big ? 20 : 17} /></span>
        <input
          ref={input}
          type="search"
          value={q}
          onFocus={load}
          onChange={(e) => (load(), setQ(e.target.value), setAt(0))}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQ("");
            else if (e.key === "ArrowDown" && hits.length) (e.preventDefault(), setAt((a) => Math.min(a + 1, hits.length - 1)));
            else if (e.key === "ArrowUp" && hits.length) (e.preventDefault(), setAt((a) => Math.max(a - 1, 0)));
            else if (e.key === "Enter" && hits[at]) (router.push(href(hits[at])), big || setQ(""), input.current?.blur());
          }}
          aria-label={labels.search}
          placeholder={labels.search}
          enterKeyHint="search"
          autoComplete="off"
          className={`w-full rounded-xl border border-gray-300 bg-white pe-11 text-gray-900 outline-none placeholder:text-gray-500 focus:border-brand focus:ring-2 focus:ring-brand-tint [&::-webkit-search-cancel-button]:hidden ${big ? "h-14 ps-12 text-[17px]" : "h-10 ps-10 text-base md:text-sm"}`}
        />
        {q && (
          <button type="button" aria-label={labels.clear} title={labels.clear} onClick={() => (setQ(""), input.current?.focus())} className="absolute inset-y-0 end-0 flex w-11 items-center justify-center text-gray-500 hover:text-gray-900">
            <Icon name="close" size={16} />
          </button>
        )}
        {!big && results}
      </div>
      {big && (results ? <div className="mx-auto max-w-2xl">{results}</div> : children)}
    </>
  );
}
