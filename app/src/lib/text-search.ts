/** Arabic-aware text matching shared by the settings menu and the help center (client-safe). */

/** No diacritics, one alef, ه/ة and ي/ى alike, Arabic digits as 0–9, any case. */
export const norm = (v: string) =>
  v
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/\s+/g, " ")
    .trim();

/** Arabic plurals that change the inside of the word, brought back to the singular. */
const PLURALS: Record<string, string> = Object.fromEntries(
  Object.entries({
    فاتوره: "فواتير", رقم: "ارقام", عميل: "عملاء زبون زبائن زباين", رساله: "رسايل مسج مسجات", قالب: "قوالب", عرض: "عروض", سعر: "اسعار", مهمه: "مهام",
    بطاقه: "بطايق كرت كروت", نموذج: "نماذج فورم", وسم: "وسوم تاق تاقات", حقل: "حقول", مجموعه: "جروب جروبات قروب قروبات", مسار: "مسارات", قاعده: "قواعد",
    مصروف: "مصاريف", ايصال: "وصل وصولات", تقرير: "تقارير", سند: "سندات", صلاحيه: "صلاحيات", ملف: "ملفات", تنبيه: "اشعار اشعارات", مدير: "مدراء",
  }).flatMap(([one, many]) => many.split(" ").map((m) => [m, one])),
);
const ending = (s: string) => (s.length > 4 ? s.replace(/(?:ات|ين|ون|يه|ها|هم|s)$/, "") : s).replace(/(?<=.{3})ه$/, "");

/** A word without the article, joined letters, common endings and the ا of a command (اربط ← ربط). */
export const stem = (w: string) => {
  let s = w.replace(/^(?:وال|بال|فال|كال|لل|ال)(?=.{2,})/, "");
  s = PLURALS[s] ?? s;
  if (/^ا.{3}$/.test(s)) s = s.slice(1);
  return ending(s);
};
export const words = (v: string) => norm(v).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** One wrong, missing, extra or swapped letter. */
export function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}
