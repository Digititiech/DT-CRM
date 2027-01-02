import Link from "next/link";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { canPlatform, type PlatformPerm } from "@/lib/platform/staff";
import { SignOutButton } from "@/components/sign-out-button";
import { PlatformNav } from "./platform-nav";
import { getPlatformConfig } from "@/lib/platform/config";
import { BrandMark } from "@/components/brand/brand";

/** The platform console: its own dark side bar, so it is never mistaken for a company's app. */
export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  if (!u.platformRole) redirect("/?denied=platform");
  const t = await getTranslations("platform.nav");
  const cfg = await getPlatformConfig();
  const tn = await getTranslations("nav");
  const items: { href: string; label: string; perm: PlatformPerm }[] = [
    { href: "/platform", label: t("home"), perm: "companies.view" },
    { href: "/platform/house", label: t("house"), perm: "companies.enter" },
    { href: "/platform/companies", label: t("companies"), perm: "companies.view" },
    { href: "/platform/plans", label: t("plans"), perm: "plans" },
    { href: "/platform/staff", label: t("staff"), perm: "staff" },
    { href: "/platform/reports", label: t("reports"), perm: "reports" },
    { href: "/platform/privacy", label: t("privacy"), perm: "staff" },
    { href: "/platform/audit", label: t("audit"), perm: "audit" },
    { href: "/platform/bin", label: t("bin"), perm: "companies.edit" },
    { href: "/platform/settings", label: t("mail"), perm: "mail" },
    { href: "/platform/api", label: t("api"), perm: "staff" },
  ];
  const [twoFa] = await getDb().select({ on: s.user.twoFactorEnabled }).from(s.user).where(eq(s.user.id, u.loginId));
  const me = { id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
  return (
    <div className="flex min-h-screen flex-col bg-background md:flex-row">
      <aside className="flex shrink-0 flex-col gap-1 bg-gray-900 text-gray-200 md:sticky md:top-0 md:h-screen md:w-56">
        <div className="flex items-center gap-2 px-4 py-4">
          {cfg.brand.logo ? <span className="rounded-md bg-white px-2 py-1"><BrandMark cfg={cfg} size={24} /></span> : <span className="rounded-md bg-teal-400 px-2 py-1 text-sm font-bold text-teal-950">DT</span>}
          <span className="font-semibold text-white">{t("title")}</span>
        </div>
        <PlatformNav items={items.filter((i) => canPlatform(me, i.perm)).map(({ href, label }) => ({ href, label })).concat({ href: "/platform/security", label: t("security") })} help={tn("help")} />
        <div className="mt-auto hidden flex-col gap-2 border-t border-gray-800 px-4 py-4 text-sm md:flex">
          <span className="truncate text-gray-400">{u.name}</span>
          <span className="text-xs text-gray-500">{u.platformRole === "admin" ? t("roleAdmin") : t("roleStaff")}</span>
          <div className="w-full"><SignOutButton label={tn("signOut")} /></div>
        </div>
      </aside>
      <main className="min-w-0 flex-1">
        {!twoFa?.on && (
          <Link href="/platform/security" className="block bg-amber-50 px-4 py-2.5 text-sm text-amber-900 md:px-8">{t("securityNotice")}</Link>
        )}
        {children}
      </main>
    </div>
  );
}
