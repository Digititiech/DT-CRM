/** Reads the articles: fills in the program's own wording and splits them into searchable sections. Server only. */
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";
import { ACTIONS, EVENTS, GROUPS, VARS, type ActionDef, type EventDef, type Group } from "@/lib/flows/registry";
import { FEATURES } from "@/lib/permissions/features";
import { ARTICLES } from "./articles";
import { CATEGORIES, type Article, type Lang } from "./types";
import type { SearchDoc } from "./search";

const MESSAGES = { ar, en } as const;

/** The text behind [[key]]; null when there is none (a test fails then). */
export function label(key: string, lang: Lang): string | null {
  if (key.startsWith("action:")) return (ACTIONS as Record<string, ActionDef>)[key.slice(7)]?.[lang] ?? null;
  if (key.startsWith("event:")) return (EVENTS as Record<string, EventDef>)[key.slice(6)]?.[lang] ?? null;
  if (key.startsWith("feature:")) {
    const f = FEATURES.find((x) => x.key === key.slice(8));
    return f ? (lang === "en" ? f.labelEn : f.labelAr) : null;
  }
  let v: unknown = MESSAGES[lang];
  for (const k of key.split(".")) v = (v as Record<string, unknown> | undefined)?.[k];
  return typeof v === "string" ? v : null;
}

/** Tables the program writes itself, so they are never behind: @flow-events, @flow-actions, @flow-variables. */
function generated(name: string, lang: Lang): string {
  const by = (rows: { group: Group; name: string; text: string }[]) =>
    (Object.keys(GROUPS) as Group[]).map((g) => [g, rows.filter((r) => r.group === g)] as const).filter(([, r]) => r.length).map(([g, r]) => `### ${GROUPS[g][lang]}\n${r.map((x) => `- **${x.name}**: ${x.text}`).join("\n")}`).join("\n\n");
  if (name === "flow-events") return by((Object.values(EVENTS) as EventDef[]).map((e) => ({ group: e.group, name: e[lang], text: e.desc[lang] })));
  if (name === "flow-actions") return by((Object.values(ACTIONS) as ActionDef[]).map((a) => ({ group: a.group, name: a[lang], text: a.desc[lang] })));
  if (name === "flow-variables") return VARS.map((v) => `- **${v[lang]}**: \`{{${v.key}}}\``).join("\n");
  throw new Error(`unknown generated block ${name}`);
}

const LABEL = /\[\[([^\]]+)\]\]/g;
const said = (k: string, lang: Lang) => (label(k, lang) ?? k).replace(/^[+\s]+/, "");
export const fillBody = (body: string, lang: Lang) =>
  body
    .trim()
    .replace(/^@([a-z-]+)$/gm, (_, n: string) => generated(n, lang))
    // A label inside bold text or a heading stays plain: bold inside bold would leave ** on the page.
    .replace(/^#{2,3} .*$|\*\*[^*\n]*\[\[[^*\n]*\*\*/gm, (part) => part.replace(LABEL, (_, k: string) => said(k, lang)))
    .replace(LABEL, (_, k: string) => `**${said(k, lang)}**`);

export const isLang = (v: unknown): v is Lang => v === "ar" || v === "en";
export const visible = (platform: boolean) => ARTICLES.filter((a) => platform || !a.platform);
export const articleBy = (slug: string, platform: boolean) => visible(platform).find((a) => a.slug === slug);

export const anchorOf = (n: number) => `s${n}`;
export type Heading = { id: string; text: string };
export const headingsOf = (body: string): Heading[] => [...body.matchAll(/^## (.+)$/gm)].map((m, i) => ({ id: anchorOf(i + 1), text: m[1] }));

const plain = (s: string) => s.replace(/^!\[[^\]]*\]\([^)]*\)$/gm, "").replace(/\*\*|`/g, "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/^(?:#{2,3} |- |\d+\. |> |! )/gm, "").replace(/\s+/g, " ").trim();

/** One entry per article with its sections: what the search box looks through. */
export function searchDocs(lang: Lang, platform: boolean): SearchDoc[] {
  return visible(platform).map((a) => {
    const t = a[lang];
    const parts = fillBody(t.body, lang).split(/^## /m);
    return {
      slug: a.slug,
      category: CATEGORIES.find((c) => c.key === a.category)![lang],
      title: t.title,
      summary: t.summary,
      keywords: t.keywords,
      sections: parts.map((p, i) => (i === 0 ? { id: "", heading: "", text: plain(p) } : { id: anchorOf(i), heading: p.slice(0, p.indexOf("\n") < 0 ? undefined : p.indexOf("\n")).trim(), text: plain(p.includes("\n") ? p.slice(p.indexOf("\n")) : "") })),
    };
  });
}

/** Which article the "?" on a page opens: the longest matching path wins, and "/" matches only itself. */
export function articleFor(path: string, platform: boolean): string | null {
  const rows = visible(platform).flatMap((a) => (a.pages ?? []).map((p) => ({ p, slug: a.slug }))).sort((x, y) => y.p.length - x.p.length);
  return rows.find((r) => path === r.p || (r.p !== "/" && path.startsWith(r.p + "/")))?.slug ?? null;
}
export type { Article };
