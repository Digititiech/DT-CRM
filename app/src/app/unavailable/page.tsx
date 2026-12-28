import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { getPlatformConfig } from "@/lib/platform/config";
import { BrandMark, PlatformFooter } from "@/components/brand/brand";
import { CompanySwitcher } from "@/components/shell/company-switcher";
import { SignOutButton } from "@/components/sign-out-button";

export const dynamic = "force-dynamic";

/** What a company's staff see when their company is paused, suspended, stopped or deleted. */
export default async function Unavailable() {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  if (u.companyId) redirect("/");
  if (!u.companyBlocked) redirect(u.platformRole ? "/platform" : "/login");
  const t = await getTranslations("unavailable");
  const tn = await getTranslations("nav");
  const cfg = await getPlatformConfig();
  const kind = ["paused", "suspended", "cancelled"].includes(u.companyBlocked) ? u.companyBlocked : "cancelled";
  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      <main className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
          <div className="mb-6 flex justify-center"><BrandMark cfg={cfg} size={48} /></div>
          <h1 className="text-xl font-bold">{t(`${kind}_title`)}</h1>
          <p className="mt-2 leading-7 text-gray-600">{t(`${kind}_body`, { company: u.companyName ?? "" })}</p>
          {(cfg.general.supportEmail || cfg.general.supportPhone) && (
            <div className="mt-6 flex flex-col gap-2">
              {cfg.general.supportPhone && <a href={`https://wa.me/${cfg.general.supportPhone.replace(/\D/g, "")}`} className="flex h-11 items-center justify-center rounded-xl bg-brand font-semibold text-white">{t("whatsapp")}</a>}
              {cfg.general.supportEmail && <a href={`mailto:${cfg.general.supportEmail}`} dir="ltr" className="flex h-11 items-center justify-center rounded-xl border border-gray-300 font-semibold">{cfg.general.supportEmail}</a>}
            </div>
          )}
          {u.companies.length > 0 && <div className="mt-6 flex justify-center"><CompanySwitcher list={u.companies} current={null} label={tn("switchCompany")} name={null} /></div>}
          <div className="mt-6 text-sm"><SignOutButton label={tn("signOut")} /></div>
        </div>
      </main>
      <PlatformFooter />
    </div>
  );
}
