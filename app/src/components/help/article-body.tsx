import Link from "next/link";
import { anchorOf } from "@/lib/help";
import { PICTURES } from "@/lib/help/pictures";
import type { Lang } from "@/lib/help/types";
import { isPublicPath } from "@/lib/seo-paths";

/** Bold, code and links inside a line. Nothing is ever read as HTML. */
function inline(text: string, pre: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g).map((p, i) => {
    if (p.startsWith("**")) return <strong key={i} className="font-semibold text-gray-900">{p.slice(2, -2)}</strong>;
    if (p.startsWith("`")) return <code key={i} dir="ltr" className="rounded bg-gray-100 px-1.5 py-0.5 text-[0.85em] text-gray-900">{p.slice(1, -1)}</code>;
    const l = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(p);
    if (l) return <Link key={i} href={l[2].startsWith("help:") ? `${pre}/help/${l[2].slice(5)}` : isPublicPath(l[2]) ? `${pre}${l[2]}` : l[2]} className="text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand">{l[1]}</Link>;
    return p;
  });
}

/** An article's text: headings with anchors, steps, lists, notes and warnings. */
export function ArticleBody({ text, pre = "", lang = "ar" }: { text: string; pre?: string; lang?: Lang }) {
  const out: React.ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let h = 0;
  const flush = () => {
    if (!list) return;
    const k = out.length;
    out.push(
      list.ordered ? (
        <ol key={k} className="space-y-2.5">
          {list.items.map((x, i) => (
            <li key={i} className="flex gap-3">
              <span aria-hidden className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-tint text-sm font-semibold text-brand-dark">{i + 1}</span>
              <span className="min-w-0 pt-px">{inline(x, pre)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <ul key={k} className="list-disc space-y-1.5 ps-6 marker:text-gray-400">{list.items.map((x, i) => <li key={i}>{inline(x, pre)}</li>)}</ul>
      ),
    );
    list = null;
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const num = /^\d+\. (.+)$/.exec(line);
    const item = num?.[1] ?? (line.startsWith("- ") ? line.slice(2) : null);
    if (item !== null) {
      if (list && list.ordered !== !!num) flush();
      (list ??= { ordered: !!num, items: [] }).items.push(item);
      continue;
    }
    flush();
    if (!line) continue;
    const k = out.length;
    const pic = /^!\[([^\]]+)\]\(([a-z-]+)\)$/.exec(line);
    if (pic) {
      const size = PICTURES[pic[2]]?.[lang];
      const phone = PICTURES[pic[2]]?.[lang === "en" ? "enM" : "arM"];
      if (size)
        out.push(
          <figure key={k} className="my-6">
            <picture>
              <source media="(max-width: 640px)" srcSet={`/help-img/${pic[2]}-m-${lang}.webp`} width={phone[0]} height={phone[1]} />
              {/* eslint-disable-next-line @next/next/no-img-element -- already small webp files with known sizes */}
              <img src={`/help-img/${pic[2]}-${lang}.webp`} alt={pic[1]} width={size[0]} height={size[1]} loading="lazy" className="h-auto w-full rounded-xl border border-gray-200" />
            </picture>
            <figcaption className="mt-2 text-sm text-gray-600">{pic[1]}</figcaption>
          </figure>,
        );
    } else if (line.startsWith("### ")) out.push(<h3 key={k} className="pt-2 font-semibold text-gray-900">{inline(line.slice(4), pre)}</h3>);
    else if (line.startsWith("## ")) out.push(<h2 key={k} id={anchorOf(++h)} className="scroll-mt-28 pt-6 md:scroll-mt-20 text-xl font-bold text-gray-900">{inline(line.slice(3), pre)}</h2>);
    else if (line.startsWith("! ")) out.push(<p key={k} className="rounded-lg bg-amber-50 px-4 py-3 text-amber-950 [&_strong]:text-inherit">{inline(line.slice(2), pre)}</p>);
    else if (line.startsWith("> ")) out.push(<p key={k} className="rounded-lg bg-gray-100 px-4 py-3">{inline(line.slice(2), pre)}</p>);
    else out.push(<p key={k}>{inline(line, pre)}</p>);
  }
  flush();
  return <div className="space-y-4 text-base leading-8 text-gray-700">{out}</div>;
}
