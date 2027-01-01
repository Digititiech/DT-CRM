import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { publicForm } from "@/lib/forms/service";
import type { FormFieldDef } from "@/db/schema";
import { PublicForm } from "./public-form";
import { staffFiller } from "@/lib/forms/staff";
import { EmbedHeight } from "./embed-height";
import { getPlatformConfig } from "@/lib/platform/config";

export const dynamic = "force-dynamic";
/** Never in search engines, but a link sent on WhatsApp previews with the form's and the company's own names. */
export async function generateMetadata({ params, searchParams }: { params: Promise<{ company: string; form: string }>; searchParams: Promise<{ lang?: string }> }): Promise<Metadata> {
  const { company, form } = await params;
  const found = await publicForm(company, form);
  const robots = { index: false };
  if (!found) return { robots };
  const f = found.form, en = (await searchParams).lang === "en";
  const title = `${(en ? f.titleEn || f.titleAr : f.titleAr || f.titleEn) || f.name} | ${found.company.name}`;
  const description = (en ? f.introEn || f.introAr : f.introAr || f.introEn)?.slice(0, 200) || undefined;
  return { title, description, robots, openGraph: { title, description, siteName: found.company.name } };
}

/** Public form page (no sign-in). Arabic by default, ?lang=en for English. */
export default async function FormPage({ params, searchParams }: { params: Promise<{ company: string; form: string }>; searchParams: Promise<{ lang?: string; c?: string; embed?: string; in?: string }> }) {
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
  // Embedded in the company's own website: no page background or company header, height sent to the host.
  const embed = sp.embed === "1";
  const staff = embed ? null : await staffFiller(found.company.id, sp.in === "1");
  return (
    <main dir={lang === "en" ? "ltr" : "rtl"} lang={lang} className={embed ? "bg-transparent p-1" : "min-h-screen bg-background px-4 py-8"}>
      {embed && <EmbedHeight form={form} />}
      {embed && <style>{"html,body{background:transparent!important;min-height:0!important}"}</style>}
      <div className={`mx-auto flex w-full flex-col gap-5 ${embed ? "max-w-none" : "max-w-lg"}`}>
        <div className={embed ? "flex justify-end" : "flex items-center justify-between"}>
          {!embed && (
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand font-bold text-white">{found.company.name.charAt(0)}</span>
            <span className="font-semibold">{found.company.name}</span>
          </div>
          )}
          <a href={`?${new URLSearchParams({ ...(sp.c ? { c: sp.c } : {}), ...(lang === "ar" ? { lang: "en" } : {}), ...(embed ? { embed: "1" } : {}), ...(sp.in === "1" ? { in: "1" } : {}) }).toString()}`} className="text-sm">{t("lang")}</a>
        </div>
        <div className={`rounded-2xl border border-line bg-surface p-6 ${embed ? "" : "shadow-sm"}`}>
          <h1 className="text-xl font-bold">{L(f.titleAr, f.titleEn) || f.name}</h1>
          {L(f.introAr, f.introEn) && <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{L(f.introAr, f.introEn)}</p>}
          {staff && <p className="mt-3 rounded-lg bg-background px-3 py-2 text-sm text-muted">{t("asStaff", { name: staff.name })}</p>}
          <PublicForm
            company={company}
            form={form}
            lang={lang}
            opened={embed ? "embed" : staff ? "inside" : "link"}
            dial={found.dial}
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
