import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ActionForm } from "@/components/action-form";
import { PhoneInput } from "@/components/phone-input";
import { btnCls, inputCls } from "@/components/ui-classes";
import { createPersonAction } from "../actions";
import { AssignFields } from "../assign-fields";
import { assignLabels, companyChoices, PlatformPerms, platformAdminOnly } from "../shared";
import { card } from "../ui";

/** Adds someone to one company, several at once, or the platform team. */
export default async function NewPerson() {
  await platformAdminOnly();
  const t = await getTranslations("platform.staff");
  const [companies, al] = [await companyChoices(), await assignLabels()];
  return (
    <div className="flex max-w-3xl flex-col gap-4 px-4 py-6 md:px-8">
      <div>
        <Link href="/platform/staff" className="text-sm text-brand">{t("title")}</Link>
        <h1 className="mt-1 text-[22px] font-bold">{t("add")}</h1>
      </div>
      <ActionForm action={createPersonAction} className="grid gap-4">
        <section className={`${card} grid gap-3 sm:grid-cols-2`}>
          <label className="grid gap-1 text-sm">{t("name")}<input name="name" required className={inputCls} /></label>
          <label className="grid gap-1 text-sm">{t("email")}<input name="email" type="email" required dir="ltr" autoComplete="off" className={inputCls} /></label>
          <div className="grid gap-1 text-sm">{t("phone")}<PhoneInput name="phone" label={t("phone")} /></div>
          <label className="grid gap-1 text-sm">{t("passwordOptional")}<input name="password" type="password" minLength={10} dir="ltr" autoComplete="new-password" className={inputCls} /></label>
          <p className="text-xs text-muted sm:col-span-2">{t("inviteHelp")}</p>
        </section>
        <section className={`${card} grid gap-3`}>
          <div>
            <h2 className="font-bold">{t("companies")}</h2>
            <p className="text-sm text-muted">{t("companiesHelp")}</p>
          </div>
          <AssignFields many companies={companies} {...al} />
        </section>
        <details className={card}>
          <summary className="cursor-pointer font-bold">{t("platformAccess")}</summary>
          <div className="mt-3 grid gap-3">
            <p className="text-sm text-muted">{t("platformHelp")}</p>
            <fieldset className="flex flex-wrap gap-4 text-sm">
              <legend className="sr-only">{t("role")}</legend>
              {(["none", "staff", "admin"] as const).map((r) => (
                <label key={r} className="flex items-center gap-1.5"><input type="radio" name="platform" value={r} defaultChecked={r === "none"} />{t(`access.${r}`)}</label>
              ))}
            </fieldset>
            <PlatformPerms current={{}} />
            <p className="text-xs text-muted">{t("adminNote")}</p>
          </div>
        </details>
        <button className={`${btnCls} justify-self-start`}>{t("add")}</button>
      </ActionForm>
    </div>
  );
}
