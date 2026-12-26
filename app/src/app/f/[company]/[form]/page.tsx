import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { publicForm } from "@/lib/forms/service";
import type { FormFieldDef } from "@/db/schema";
import { PublicForm } from "./public-form";
import { getPlatformConfig } from "@/lib/platform/config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false } };

/** Public form page (no sign-in). Arabic by default, ?lang=en for English. */
export default async function FormPage({ params, searchParams }: { params: Promise<{ company: string; form: string }>; searchParams: Promise<{ lang?: string; c?: string }> }) {
  const { company, form } = await params;
  const sp = await searchParams;
  const lang = sp.lang === "en" ? "en" : "ar";
  const t = await getTranslations({ locale: lang, namespace: "forms.public" });
  const found = await publicForm(company, form);
  if (!found) {
    return (
      <main dir={lang === "en" ? "ltr" : "rtl"} className="flex min-h-screen items-center justify-center bg-background p-6">
        <p className="text-muted">{t("notFound")}</p>
      </main>
    );
  }
  const f = found.form;
  const legal = (await getPlatformConfig()).legal;
  const hasPrivacy = !!(legal.privacyAr || legal.privacyEn);
  const L = (ar: string, en: string) => (lang === "en" ? en || ar : ar || en);
  return (
    <main dir={lang === "en" ? "ltr" : "rtl"} lang={lang} className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto flex w-full max-w-lg flex-col gap-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand font-bold text-white">{found.company.name.charAt(0)}</span>
            <span className="font-semibold">{found.company.name}</span>
          </div>
          <a href={`?${new URLSearchParams({ ...(sp.c ? { c: sp.c } : {}), ...(lang === "ar" ? { lang: "en" } : {}) }).toString()}`} className="text-sm">{t("lang")}</a>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-6 shadow-sm">
          <h1 className="text-xl font-bold">{L(f.titleAr, f.titleEn) || f.name}</h1>
          {L(f.introAr, f.introEn) && <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{L(f.introAr, f.introEn)}</p>}
          <PublicForm
            company={company}
            form={form}
            lang={lang}
            token={sp.c ?? null}
            fields={(f.fields as FormFieldDef[]).map((q) => ({ key: q.key, label: L(q.labelAr, q.labelEn), type: q.type, required: !!q.required, options: (q.options ?? []).map((o) => ({ value: o.value, label: L(o.labelAr, o.labelEn) })) }))}
            text={{ submit: t("submit"), required: t("required"), invalidPhone: t("invalidPhone"), invalidEmail: t("invalidEmail"), tooLarge: t("tooLarge"), failed: t("failed"), choose: t("choose") }}
          />
        </div>
        {hasPrivacy && (
          <p className="text-center text-xs text-gray-500">
            {t("privacyNote")} <a href="/legal/privacy" target="_blank" rel="noopener" className="font-semibold text-brand">{t("privacyLink")}</a>
          </p>
        )}
      </div>
    </main>
  );
}
