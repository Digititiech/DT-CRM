import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { needsSetup } from "@/lib/setup";
import { getPlatformConfig } from "@/lib/platform/config";

export const dynamic = "force-dynamic";

/** On a fresh server, send the first visitor to the one-time setup page. Shows the platform's support contact. */
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  if (await needsSetup()) redirect("/setup");
  const g = (await getPlatformConfig().catch(() => null))?.general;
  const t = await getTranslations("login");
  const has = g && (g.supportEmail || g.supportPhone);
  return (
    <>
      {children}
      {has && (
        <p className="fixed inset-x-0 bottom-0 flex flex-wrap justify-center gap-x-4 bg-white/90 px-4 py-2 text-center text-xs text-gray-600">
          <span>{t("supportLine")}</span>
          {g.supportEmail && <a href={`mailto:${g.supportEmail}`} dir="ltr" className="font-semibold text-brand">{g.supportEmail}</a>}
          {g.supportPhone && <a href={`https://wa.me/${g.supportPhone.replace(/\D/g, "")}`} dir="ltr" className="font-semibold text-brand">{g.supportPhone}</a>}
        </p>
      )}
    </>
  );
}
