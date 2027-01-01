"use server";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { assertExtra } from "@/lib/guard";
import { checkImport, readImport, runImport, type Decision } from "@/lib/contacts/import-csv";
import { readSheet } from "@/lib/contacts/sheet";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

const AR: Record<string, string> = {
  "choose a file": "اختر ملف Excel أو CSV.",
  "up to 10 MB": "حجم الملف حتى 10 ميغابايت.",
  "the file is too large": "محتوى الملف أكبر من المسموح.",
  "the file could not be read": "تعذّرت قراءة الملف. احفظه من جديد بصيغة xlsx أو CSV وارفعه.",
  "this is the old .xls format": "هذه صيغة Excel القديمة (xls). افتح الملف واحفظه بصيغة xlsx.",
  "the file has no customers": "الملف لا يحتوي عملاء تحت صف العناوين.",
  "the file needs a phone column": "حدّد العمود الذي فيه رقم الهاتف.",
  "one column for each piece of data": "اخترت البيان نفسه لعمودين. أبقِ واحداً.",
  "choose what to do with existing customers": "اختر ما يحدث للعملاء الموجودين.",
  "up to 20,000 customers per file": "حتى 20,000 عميل في الملف الواحد.",
};

async function run<T>(f: FormData, fn: (a: ReturnType<typeof actorOf>, rows: string[][], map: (string | null)[]) => Promise<T>): Promise<Result<T>> {
  try {
    const u = await assertExtra("contacts", "import");
    const file = f.get("file");
    if (!(file instanceof File) || !file.size) throw new Error("choose a file");
    if (file.size > 10 * 1024 * 1024) throw new Error("up to 10 MB");
    const map = JSON.parse(String(f.get("map") ?? "[]")) as unknown;
    const clean = Array.isArray(map) ? map.slice(0, 500).map((m) => (typeof m === "string" && m ? m : null)) : [];
    return { ok: true, data: await fn(actorOf(u), readSheet(new Uint8Array(await file.arrayBuffer())), clean) };
  } catch (e) {
    const m = e instanceof Error ? e.message : "error";
    const ar = (await getLocale()) !== "en";
    return { ok: false, error: AR[m] ? (ar ? AR[m] : m[0].toUpperCase() + m.slice(1)) : ar ? "تعذّر الاستيراد. أعد المحاولة." : "The import failed. Try again." };
  }
}

/** Step 2: the file's columns and a first guess at each. */
export async function readImportAction(f: FormData) {
  return run(f, (a, rows) => readImport(a, rows));
}
/** Step 3: a trial run that saves nothing. */
export async function checkImportAction(f: FormData) {
  return run(f, checkImport);
}
/** Step 4: for real, with the person's decision about customers already there. */
export async function runImportAction(f: FormData) {
  const r = await run(f, (a, rows, map) => runImport(a, rows, map, String(f.get("decision") ?? "") as Decision));
  if (r.ok) revalidatePath("/contacts");
  return r;
}
