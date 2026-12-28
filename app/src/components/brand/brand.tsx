import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { langPrefix } from "@/lib/seo";
import { getPlatformConfig, type PlatformConfig } from "@/lib/platform/config";

/** The platform's logo (uploaded in Platform → Settings), or the DT mark when none is set. */
export function BrandMark({ cfg, size = 44, dark = false }: { cfg: Pick<PlatformConfig, "brand" | "general">; size?: number; dark?: boolean }) {
  return cfg.brand.logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/api/platform/logo?v=${encodeURIComponent(cfg.brand.logo)}`} alt={cfg.general.name} style={{ height: size }} className="w-auto max-w-[180px] object-contain" />
  ) : (
    <span style={{ height: size, width: size }} className={`flex items-center justify-center rounded-xl font-bold ${dark ? "bg-teal-400 text-teal-950" : "bg-brand text-white"}`}>
      DT
    </span>
  );
}

/** Support contacts, legal links and the operator's name: the footer of every public page. */
export async function PlatformFooter({ className = "" }: { className?: string }) {
  const cfg = await getPlatformConfig().catch(() => null);
  if (!cfg) return null;
  const t = await getTranslations("legal");
  const locale = await getLocale();
  const pre = await langPrefix();
  const owner = (locale === "en" ? cfg.operator.legalNameEn : cfg.operator.legalNameAr) || cfg.operator.legalNameAr || cfg.operator.legalNameEn || cfg.general.name;
  const g = cfg.general;
  return (
    <footer className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-3 text-center text-xs text-gray-600 ${className}`}>
      {(g.supportEmail || g.supportPhone) && <span>{t("support")}</span>}
      {g.supportEmail && <a href={`mailto:${g.supportEmail}`} dir="ltr" className="font-semibold text-brand">{g.supportEmail}</a>}
      {g.supportPhone && <a href={`https://wa.me/${g.supportPhone.replace(/\D/g, "")}`} dir="ltr" className="font-semibold text-brand">{g.supportPhone}</a>}
      {(cfg.legal.privacyAr || cfg.legal.privacyEn) && <Link href={`${pre}/legal/privacy`} className="hover:text-brand">{t("privacy")}</Link>}
      {(cfg.legal.termsAr || cfg.legal.termsEn) && <Link href={`${pre}/legal/terms`} className="hover:text-brand">{t("terms")}</Link>}
      <span>© {new Date().getFullYear()} {owner}</span>
    </footer>
  );
}
