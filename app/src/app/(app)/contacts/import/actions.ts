"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertExtra } from "@/lib/guard";
import { importContactsCsv } from "@/lib/contacts/import-csv";

export type ImportState = null | ({ ok: true; created: number; updated: number; skipped: { row: number; reason: string }[] }) | { ok: false; error: string };

const MESSAGES: Record<string, string> = {
  "the file has no customers": "الملف لا يحتوي عملاء",
  "the file needs a phone column": "الملف يحتاج عمود «رقم الهاتف»",
  "up to 20,000 customers per file": "حتى 20,000 عميل في الملف الواحد",
};

export async function importContactsAction(_: ImportState, f: FormData): Promise<ImportState> {
  try {
    const u = await assertExtra("contacts", "import");
    const file = f.get("file");
    if (!(file instanceof File) || !file.size) return { ok: false, error: "اختر ملف CSV" };
    if (file.size > 10 * 1024 * 1024) return { ok: false, error: "الحد 10 ميغابايت" };
    const r = await importContactsCsv(actorOf(u), await file.text());
    revalidatePath("/contacts");
    return { ok: true, ...r };
  } catch (e) {
    const m = e instanceof Error ? e.message : "error";
    return { ok: false, error: MESSAGES[m] ?? "تعذّر الاستيراد" };
  }
}
