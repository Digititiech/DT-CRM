import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const u = await getSessionUser();
  if (u?.role !== "admin") redirect("/");
  const t = await getTranslations("settings");
  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <nav className="mt-4 flex gap-2 border-b border-line pb-3 text-sm">
        <Link href="/settings" className="rounded-md px-3 py-1.5 hover:bg-surface">{t("general")}</Link>
        <Link href="/settings/numbers" className="rounded-md px-3 py-1.5 hover:bg-surface">{t("numbers")}</Link>
        <Link href="/settings/users" className="rounded-md px-3 py-1.5 hover:bg-surface">{t("users")}</Link>
      </nav>
      <div className="mt-6">{children}</div>
    </div>
  );
}
