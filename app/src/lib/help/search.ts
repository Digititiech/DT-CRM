/** Ranked search over the help articles (client-safe, runs as you type). */
import { near, norm, stem, words } from "@/lib/text-search";

export type SearchDoc = { slug: string; category: string; title: string; summary: string; keywords: string; sections: { id: string; heading: string; text: string }[] };
export type SearchHit = { slug: string; title: string; category: string; sectionId: string; heading: string; snippet: string; score: number };

/** Words that carry no topic: "how do I …", "كيف …". */
const NOISE = new Set(words("كيف كيفية طريقة شلون وش ايش ليش لماذا هل ما ماذا من في على عن الى إلى او أو و مع هذا هذه عند اريد أريد ابغى ابي يمكن ممكن عندي لي انا تغيير اغير how do i to the a an is are my can what why when where with for in on of and or it me does not"));

type Index = { doc: SearchDoc; title: string[]; keys: string[]; summary: string[]; sections: { heading: string[]; text: string[] }[] };
const stems = (s: string) => words(s).map(stem);
export const buildIndex = (docs: SearchDoc[]): Index[] =>
  docs.map((doc) => ({ doc, title: stems(doc.title), keys: stems(doc.keywords), summary: stems(doc.summary), sections: doc.sections.map((s) => ({ heading: stems(s.heading), text: stems(s.text) })) }));

/** Words people use for the same thing. A synonym counts a little less than the word itself. */
const SAME: string[][] = [
  "خصم تخفيض تنزيل حسم discount", "فاتوره invoice bill", "تسعيره عرض quote quotation estimate", "موظف يوزر مستخدم عضو employee user staff", "زبون عميل customer client contact",
  "باسورد مرور سر password", "جوال هاتف تلفون موبايل phone mobile", "ايميل بريد email mail", "حذف مسح ازاله delete remove", "الغاء ابطال كنسل cancel void",
  "تقرير احصاييات report", "تذكير تنبيه اشعار reminder alert notification", "استيراد رفع import upload", "تصدير تنزيل تحميل export download", "لوحه رييسيه داشبورد dashboard home",
  "ربط توصيل تكامل connect integration", "اتمته تلقايي الي automation automatic", "تحصيل سداد دفع payment pay", "كشف statement", "شكوي complaint", "ضريبه vat trn tax", "قالب template", "حمله برودكاست campaign broadcast",
].map((g) => [...new Set(words(g).map(stem))]);
const sameAs = (q: string) => [...new Set(SAME.filter((g) => g.includes(q)).flat())].filter((w) => w !== q);

/** 1 for the same word, less for a beginning, least for a one-letter slip; 0 for no match. */
function direct(q: string, list: string[]): number {
  let best = 0;
  for (const w of list) {
    if (w === q) return 1;
    if (q.length >= 2 && w.startsWith(q)) best = Math.max(best, 0.8);
    else if (q.length >= 4 && w.length >= 4 && (q.startsWith(w) || near(q, w))) best = Math.max(best, 0.5);
  }
  return best;
}

export function search(index: Index[], query: string, limit = 12): SearchHit[] {
  const all = words(query);
  const meaning = all.filter((w) => !NOISE.has(w)).map(stem);
  const qs = [...new Set(meaning.length ? meaning : all.map(stem))].slice(0, 8);
  if (!qs.length) return [];
  const others = new Map(qs.map((q) => [q, sameAs(q)]));
  const match = (q: string, list: string[]) => Math.max(direct(q, list), ...others.get(q)!.map((w) => (list.includes(w) ? 0.7 : 0)));
  const asked = norm(query), askedStems = stems(query).join(" ");
  const hits: (SearchHit & { found: number })[] = [];
  for (const x of index) {
    let score = 0, found = 0;
    const per = x.sections.map(() => 0);
    for (const q of qs) {
      const head = Math.max(match(q, x.title) * 10, match(q, x.keys) * 7, match(q, x.summary) * 4);
      let body = 0;
      x.sections.forEach((s, i) => {
        const v = Math.max(match(q, s.heading) * 5, match(q, s.text) * 1.5);
        per[i] += v;
        body = Math.max(body, v);
      });
      if (head || body) found++;
      score += head + body;
    }
    if (!found) continue;
    // The article's own name, or a section's, typed as it is written comes first.
    const title = norm(x.doc.title);
    if (title === asked || x.title.join(" ") === askedStems) score += 100;
    else if (asked.length > 2 && title.includes(asked)) score += 12;
    const named = x.doc.sections.findIndex((s) => s.heading && norm(s.heading) === asked);
    if (named >= 0) score += 30;
    // The section to open: the best one, unless the article as a whole is the answer.
    const best = named >= 0 ? named : per.indexOf(Math.max(...per));
    const sec = x.doc.sections[best];
    const useSection = named >= 0 || best > 0 && per[best] > per[0] && !qs.every((q) => match(q, x.title) >= 0.8);
    hits.push({ slug: x.doc.slug, title: x.doc.title, category: x.doc.category, sectionId: useSection ? sec.id : "", heading: useSection ? sec.heading : "", snippet: useSection ? cut(sec.text, qs) : x.doc.summary, score, found });
  }
  // Articles with every word come first; if there are any, those with fewer words are left out.
  const top = Math.max(0, ...hits.map((h) => h.found));
  return hits.filter((h) => h.found === top).sort((a, b) => b.score - a.score).slice(0, limit);
}

/** About 140 letters around the first match. */
function cut(text: string, qs: string[]): string {
  const parts = text.split(" ");
  const at = Math.max(0, parts.findIndex((w) => qs.some((q) => direct(q, stems(w)) >= 0.5)));
  const from = Math.max(0, at - 6);
  let out = "";
  for (let i = from; i < parts.length && out.length < 140; i++) out += (out ? " " : "") + parts[i];
  return `${from ? "… " : ""}${out}${out.length < parts.slice(from).join(" ").length ? " …" : ""}`;
}

/** Pieces of a text with the searched words marked, for showing results. */
export function highlight(text: string, query: string): { text: string; hit: boolean }[] {
  const qs = words(query).filter((w) => !NOISE.has(w)).map(stem).filter((w) => w.length > 1);
  return text.split(/(\s+)/).map((w) => ({ text: w, hit: !!w.trim() && qs.some((q) => direct(q, stems(w)) >= 0.8) }));
}
