"use server";
import { FormError, submitForm } from "@/lib/forms/service";

export type SubmitResult = { ok: true; thanks: string } | { ok: false; field: string | null; error: string };

/** Public submission. No sign-in; validation and storage happen on the server. */
export async function submitPublicForm(company: string, form: string, lang: "ar" | "en", _: unknown, data: FormData): Promise<SubmitResult> {
  try {
    const r = await submitForm(company, form, data);
    return { ok: true, thanks: lang === "en" ? r.thanks.en : r.thanks.ar };
  } catch (e) {
    if (e instanceof FormError) return { ok: false, field: e.field, error: e.message };
    console.error("form submit failed", e);
    return { ok: false, field: null, error: "failed" };
  }
}
