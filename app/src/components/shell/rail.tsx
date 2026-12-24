"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { SignOutButton } from "@/components/sign-out-button";

export type RailItem = { href: string; label: string; icon: IconName; badge?: number; active?: boolean };

/** The dark icon rail from the design (desktop), and a bottom bar on phones. */
export function Rail({
  items,
  settings,
  user,
  labels,
  localeToggle,
}: {
  items: RailItem[];
  settings?: RailItem;
  user: { name: string; company: string | null; platform: boolean };
  labels: { signOut: string; language: string; platform: string; account: string };
  localeToggle: React.ReactNode;
}) {
  const path = usePathname();
  const isActive = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  items = items.map((i) => ({ ...i, active: isActive(i.href) }));
  if (settings) settings = { ...settings, active: isActive(settings.href) };
  const link = (i: RailItem) => (
    <Link
      key={i.href}
      href={i.href}
      aria-label={i.label}
      title={i.label}
      aria-current={i.active ? "page" : undefined}
      className={`relative flex h-11 w-12 items-center justify-center rounded-xl ${i.active ? "bg-rail-active text-white" : "text-rail-ink hover:bg-rail-active/60 hover:text-white"}`}
    >
      <Icon name={i.icon} size={22} />
      {!!i.badge && (
        <span className="absolute -top-0.5 start-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-orange-700 px-1 text-[11px] font-bold text-white">
          {i.badge > 99 ? "99+" : i.badge}
        </span>
      )}
    </Link>
  );
  return (
    <>
      <nav aria-label="القائمة" className="sticky top-0 hidden h-screen w-[72px] shrink-0 flex-col items-center gap-1 bg-rail py-4 md:flex">
        <Link href="/" className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500 text-[15px] font-bold text-teal-950">
          DT
        </Link>
        {items.map(link)}
        <span className="flex-1" />
        {settings && link(settings)}
        <details className="relative mt-1">
          <summary
            aria-label={labels.account}
            className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-full bg-brand-tint text-[13px] font-semibold text-brand-dark"
          >
            {user.name.charAt(0)}
          </summary>
          <div className="absolute bottom-0 start-12 z-50 w-60 rounded-xl border border-line bg-surface p-2 text-sm shadow-xl">
            <div className="px-3 py-2">
              <div className="font-semibold">{user.name}</div>
              {user.company && <div className="text-subtle">{user.company}</div>}
            </div>
            {localeToggle}
            {user.platform && (
              <Link href="/platform" className="block rounded-md px-3 py-1.5 hover:bg-background">
                {labels.platform}
              </Link>
            )}
            <SignOutButton label={labels.signOut} />
          </div>
        </details>
      </nav>
      <nav aria-label="القائمة" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {items.slice(0, 5).map((i) => (
          <Link key={i.href} href={i.href} aria-current={i.active ? "page" : undefined} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${i.active ? "text-brand" : "text-subtle"}`}>
            <span className="relative">
              <Icon name={i.icon} size={22} />
              {!!i.badge && <span className="absolute -top-1 -end-2 h-4 min-w-4 rounded-full bg-orange-700 px-1 text-[10px] font-bold leading-4 text-white">{i.badge}</span>}
            </span>
            {i.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
