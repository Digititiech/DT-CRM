import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { listCompanies } from "@/lib/platform/companies";
import { FEATURES, companyHas, type CompanyFeatures } from "@/lib/permissions/features";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { SignOutButton } from "@/components/sign-out-button";
import { createCompanyAction, deleteCompanyAction, enterCompanyAction, saveFeaturesAction } from "./actions";

/** Platform management: companies, entering a company, and each company's features. */
export default async function Platform() {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  if (!u.platformRole) redirect("/");
  const t = await getTranslations("platform");
  const tn = await getTranslations("nav");
  const locale = await getLocale();
  const companies = await listCompanies({ id: u.id, platformRole: u.platformRole });
  const label = (f: (typeof FEATURES)[number]) => (locale === "en" ? f.labelEn : f.labelAr);
  return (
    <div className="min-h-screen bg-background">
      <header className="flex items-center gap-3 bg-gray-900 px-6 py-3 text-white">
        <span className="rounded-md bg-teal-500 px-2 py-1 text-sm font-bold text-teal-950">DT</span>
        <h1 className="flex-1 font-semibold">{t("title")}</h1>
        {u.platformRole === "admin" && <Link href="/platform/settings" className="text-sm text-gray-300 hover:text-white">{t("mail")}</Link>}
        <span className="text-sm text-gray-300">{u.name}</span>
        <div className="w-28"><SignOutButton label={tn("signOut")} /></div>
      </header>
      <main className="mx-auto grid max-w-6xl gap-6 p-6 lg:grid-cols-[2fr_1fr]">
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">{t("companies")}</h2>
          {companies.length === 0 && <p className="text-muted">{t("noCompanies")}</p>}
          {companies.map((c) => (
            <details key={c.id} className="rounded-lg border border-line bg-surface">
              <summary className="flex cursor-pointer items-center gap-3 p-4">
                <span className="flex-1 font-semibold">{c.name}</span>
                <span className="text-sm text-muted" dir="ltr">{c.slug}</span>
                <span className="rounded bg-background px-2 py-0.5 text-xs">{c.status}</span>
                {u.platformRole === "admin" && c.users === 0 && (
                  <form action={deleteCompanyAction.bind(null, c.id)}>
                    <button className="rounded-md border border-red-200 px-3 py-1.5 text-sm text-red-700 hover:bg-red-50">{t("deleteEmpty")}</button>
                  </form>
                )}
                {u.platformRole === "admin" && (
                  <Link href={`/platform/import/${c.id}`} className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-background">{t("import")}</Link>
                )}
                <form action={enterCompanyAction.bind(null, c.id)}>
                  <button className={btnCls}>{t("enter")}</button>
                </form>
              </summary>
              <ActionForm action={saveFeaturesAction.bind(null, c.id)} className="space-y-3 border-t border-line p-4">
                <p className="text-sm text-muted">{t("featuresHelp")}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {FEATURES.map((f) => (
                    <label key={f.key} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name={`f_${f.key}`} defaultChecked={companyHas(c.features as CompanyFeatures, f.key)} />
                      {label(f)}
                    </label>
                  ))}
                </div>
                <button className={btnCls}>{t("save")}</button>
              </ActionForm>
            </details>
          ))}
        </section>
        <section className="h-fit rounded-lg border border-line bg-surface p-4">
          <h2 className="mb-3 font-semibold">{t("createCompany")}</h2>
          <ActionForm action={createCompanyAction} resetOnSuccess className="grid gap-2">
            <input name="name" required placeholder={t("companyName")} className={inputCls} />
            <input name="slug" dir="ltr" placeholder={t("slug")} className={inputCls} />
            <input name="ownerName" required placeholder={t("ownerName")} className={inputCls} />
            <input name="ownerEmail" type="email" required dir="ltr" placeholder={t("ownerEmail")} className={inputCls} />
            <input name="ownerPassword" type="password" minLength={10} dir="ltr" autoComplete="new-password" placeholder={t("ownerPassword")} className={inputCls} />
            <div className="grid grid-cols-2 gap-2">
              <input name="maxUsers" type="number" min={0} placeholder={t("maxUsers")} className={inputCls} />
              <input name="maxNumbers" type="number" min={0} placeholder={t("maxNumbers")} className={inputCls} />
            </div>
            <button className={btnCls}>{t("createCompany")}</button>
          </ActionForm>
        </section>
      </main>
    </div>
  );
}
