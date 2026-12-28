"use server";
import { FormError, publicForm, submitForm, type FormVia } from "@/lib/forms/service";
import { staffFiller } from "@/lib/forms/staff";

export type SubmitResult = { ok: true; thanks: string } | { ok: false; field: string | null; error: string };

/** Public submission. No sign-in; validation and storage happen on the server. */
export async function submitPublicForm(company: string, form: string, lang: "ar" | "en", opened: "inside" | "embed" | "link", _: unknown, data: FormData): Promise<SubmitResult> {
  try {
    const found = opened === "inside" ? await publicForm(company, form) : null;
    const staff = found ? await staffFiller(found.company.id, true) : null;
    const via: FormVia = staff ? { kind: "staff", ...staff } : { kind: opened === "embed" ? "embed" : "link" };
    const r = await submitForm(company, form, data, undefined, via);
    return { ok: true, thanks: lang === "en" ? r.thanks.en : r.thanks.ar };
  } catch (e) {
    if (e instanceof FormError) return { ok: false, field: e.field, error: e.message };
    console.error("form submit failed", e);
    return { ok: false, field: null, error: "failed" };
  }
}
