import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { BrandMark, PlatformFooter } from "@/components/brand/brand";
import { getDates } from "@/lib/dates-server";
import { deletionStatus } from "@/lib/meta/signed-request";
import { getPlatformConfig } from "@/lib/platform/config";
import { publicMeta } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legal");
  return publicMeta("/legal/data-deletion", { title: t("deletion"), description: t("deletionDesc", { name: (await getPlatformConfig()).general.name }) });
}

/** How to have your data deleted, and the state of a request that came through Meta. */
export default async function DataDeletion({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const [cfg, t, dt] = [await getPlatformConfig(), await getTranslations("legal"), await getDates()];
  const found = code ? await deletionStatus(code) : null;
  const email = cfg.operator.email || cfg.general.supportEmail;
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="border-b border-gray-200"><div className="mx-auto flex max-w-3xl items-center gap-3 px-6 py-4"><BrandMark cfg={cfg} size={36} /><span className="text-sm font-semibold text-gray-700">{cfg.general.name}</span></div></header>
      <main className="mx-auto w-full max-w-3xl flex-1 space-y-8 px-6 py-10 text-[15px] leading-7 text-gray-800">
        <h1 className="text-[28px] font-bold text-gray-900">{t("deletion")}</h1>
        {code && (
          <section role="status" className={`rounded-xl p-5 ${found ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-900"}`}>
            {found ? t(found.removed ? "delDone" : "delNothing", { date: dt.day(found.at) }) : t("delUnknown")}
          </section>
        )}
        <section><h2 className="text-lg font-bold text-gray-900">{t("delStaffTitle")}</h2><p>{t("delStaff")}</p></section>
        <section><h2 className="text-lg font-bold text-gray-900">{t("delCustomerTitle")}</h2><p>{t("delCustomer")}</p></section>
        {email && <section><h2 className="text-lg font-bold text-gray-900">{t("delAskTitle")}</h2><p>{t("delAsk")} <a href={`mailto:${email}`} dir="ltr" className="text-brand underline">{email}</a></p></section>}
      </main>
      <PlatformFooter className="border-t border-gray-200" />
    </div>
  );
}
