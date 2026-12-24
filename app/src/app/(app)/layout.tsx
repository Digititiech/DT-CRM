import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { exitCompanyAction } from "@/app/platform/actions";
import { setLocale } from "@/lib/locale-actions";
import { SignOutButton } from "@/components/sign-out-button";
import { actorOf } from "@/lib/auth";
import { unreadCount } from "@/lib/work/service";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const t = await getTranslations("nav");
  const tp0 = await getTranslations("platform");
  const locale = await getLocale();
  const unread = await unreadCount(actorOf(user));
  const items = [
    { href: "/inbox", label: t("inbox") },
    { href: "/notifications", label: unread ? `${t("notifications")} (${unread})` : t("notifications") },
    { href: "/contacts", label: t("contacts") },
    { href: "/work", label: t("work") },
    ...(user.role !== "agent" ? [{ href: "/assign", label: t("assign") }] : []),
    ...(user.role === "admin" ? [{ href: "/settings", label: t("settings") }] : []),
    ...(user.platformRole ? [{ href: "/platform", label: tp0("title") }] : []),
  ];
  const tp = await getTranslations("platform");
  return (
    <>
    {user.actingAsPlatform && (
      <div role="status" className="flex items-center gap-3 bg-orange-900 px-5 py-2 text-sm text-white">
        <span className="flex-1">{tp("banner", { company: user.companyName ?? "" })}</span>
        <form action={exitCompanyAction}>
          <button className="rounded-md bg-white px-3 py-1 font-semibold text-orange-900">{tp("exit")}</button>
        </form>
      </div>
    )}
    <div className="flex min-h-screen">
      <aside className="flex w-56 shrink-0 flex-col border-e border-line bg-surface">
        <Link href="/" className="px-5 py-4 text-lg font-semibold text-brand">DT-CRM</Link>
        <nav className="flex-1 space-y-1 px-3">
          {items.map((i) => (
            <Link key={i.href} href={i.href} className="block rounded-md px-3 py-2 hover:bg-background">
              {i.label}
            </Link>
          ))}
        </nav>
        <div className="space-y-2 border-t border-line p-3 text-sm">
          <div className="truncate px-3 text-muted">{user.name}</div>
          <form action={setLocale}>
            <input type="hidden" name="locale" value={locale === "en" ? "ar" : "en"} />
            <button className="w-full rounded-md px-3 py-1.5 text-start hover:bg-background">{t("language")}</button>
          </form>
          <SignOutButton label={t("signOut")} />
        </div>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
    </>
  );
}
