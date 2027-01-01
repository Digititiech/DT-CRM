"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";
import { HelpLink } from "@/components/help/help-link";
import type { MyCompany } from "@/lib/session";
import { CompanySwitcher } from "./company-switcher";
import { SearchButton } from "./search-box";
import { SignOutButton } from "@/components/sign-out-button";

/**
 * The bar across the top of every page (desktop): notifications and the
 * account menu (language, platform, sign out). Phones keep their bottom bar.
 */
export function TopBar({
  user,
  unread,
  labels,
  localeToggle,
  companies,
}: {
  user: { name: string; company: string | null; platform: boolean };
  /** The person's companies, when they work in more than one. */
  companies: { list: MyCompany[]; current: string | null; label: string };
  unread: number;
  labels: { search: string; notifications: string; help: string; signOut: string; platform: string; account: string };
  localeToggle: React.ReactNode;
}) {
  const path = usePathname();
  const onBell = path === "/notifications";
  return (
    <header className="sticky top-0 z-30 hidden h-14 items-center gap-2 border-b border-line bg-surface/95 px-5 backdrop-blur md:flex">
      {companies.list.length ? <CompanySwitcher {...companies} name={user.company} /> : user.company && <span className="truncate text-sm font-semibold text-gray-700">{user.company}</span>}
      <span className="flex-1" />
      <SearchButton label={labels.search} hint="Ctrl+K" className="flex h-10 w-64 items-center gap-2 rounded-[10px] border border-line bg-background px-3 text-sm text-subtle hover:border-brand/40">
        <span className="truncate">{labels.search}</span>
      </SearchButton>
      <HelpLink label={labels.help} className="flex h-10 w-10 items-center justify-center rounded-full text-gray-600 hover:bg-background" />
      <Link
        href="/notifications"
        aria-label={unread ? `${labels.notifications} (${unread})` : labels.notifications}
        title={labels.notifications}
        aria-current={onBell ? "page" : undefined}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full ${onBell ? "bg-brand-soft text-brand" : "text-gray-600 hover:bg-background"}`}
      >
        <Icon name="bell" size={20} />
        {unread > 0 && (
          <span className="absolute -top-0.5 end-0 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-orange-700 px-1 text-[11px] font-bold text-white ring-2 ring-surface">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Link>
      <details className="relative">
        <summary aria-label={labels.account} className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-full py-1 pe-3 ps-1 hover:bg-background">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-tint text-[13px] font-semibold text-brand-dark">{user.name.charAt(0)}</span>
          <span className="max-w-40 truncate text-sm font-semibold">{user.name}</span>
          <Icon name="chevron" size={14} />
        </summary>
        <div className="absolute end-0 top-12 z-50 w-60 rounded-xl border border-line bg-surface p-2 text-sm shadow-xl">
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
    </header>
  );
}
