"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { FEATURES } from "@/lib/permissions/features";

/**
 * A page the person may not open sends them back with ?denied=<feature>. Say which page and who can open it: landing on
 * the home page without a word looked like a broken link (Mi'mar's review, 2027-01-02).
 */
export function DeniedNotice() {
  const key = useSearchParams().get("denied");
  const path = usePathname();
  const router = useRouter();
  const t = useTranslations("denied");
  const en = useLocale() === "en";
  if (!key) return null;
  const f = FEATURES.find((x) => x.key === key);
  const name = f ? (en ? f.labelEn : f.labelAr) : key === "settings" ? t("settings") : key === "platform" ? t("platform") : null;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-950">
      <span>{name ? t("named", { name }) : t("page")} {t("ask")}</span>
      <Link href="/help/employees" className="font-semibold underline">{t("why")}</Link>
      <button type="button" onClick={() => router.replace(path)} className="font-semibold underline">{t("ok")}</button>
    </div>
  );
}
