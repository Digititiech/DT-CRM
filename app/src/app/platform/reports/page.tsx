import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { requirePlatform } from "@/lib/guard";
import { companiesWithStats } from "@/lib/platform/stats";
import { canPlatform } from "@/lib/platform/staff";
import { getPlans } from "@/lib/platform/plans";

/** Usage per company: who is active, how much they use, and who may leave. */
export default async function PlatformReports({ searchParams }: { searchParams: Promise<{ sort?: string }> }) {
  const u = await requirePlatform("reports");
  const me = { id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
  if (!canPlatform(me, "reports")) redirect("/platform");
  const sp = await searchParams;
  const t = await getTranslations("platform.reports");
  const fmt = await getFormatter();
  const [all, plans] = await Promise.all([companiesWithStats(me, undefined, "reports"), getPlans()]);
  const keys = ["messages_30d", "contacts", "active_users", "open_cards"] as const;
  const sort = (keys as readonly string[]).includes(sp.sort ?? "") ? (sp.sort as (typeof keys)[number]) : "messages_30d";
  const list = all.filter((c) => c.status !== "archived").sort((a, b) => (b.stats?.[sort] ?? 0) - (a.stats?.[sort] ?? 0));
  const max = Math.max(1, ...list.map((c) => c.stats?.messages_30d ?? 0));
  return (
    <div className="flex flex-col gap-4 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <p className="text-sm text-muted">{t("help")}</p>
        </div>
        <a href="/api/platform/report" className="flex h-9 items-center rounded-[10px] border border-line px-3 text-sm font-semibold">{t("export")}</a>
      </div>
      <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="bg-line-soft text-xs text-gray-600">
            <tr>
              <th className="px-3 py-2.5 text-start font-semibold">{t("company")}</th>
              <th className="px-3 py-2.5 text-start font-semibold">{t("plan")}</th>
              {keys.map((k) => (
                <th key={k} className="px-3 py-2.5 text-start font-semibold">
                  <Link href={`/platform/reports?sort=${k}`} aria-current={sort === k ? "true" : undefined} className={sort === k ? "text-brand" : "text-gray-600"}>{t(k)}{sort === k ? " ↓" : ""}</Link>
                </th>
              ))}
              <th className="px-3 py-2.5 text-start font-semibold">{t("lastLogin")}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id} className="border-t border-line-soft">
                <td className="px-3 py-2.5"><Link href={`/platform/companies/${c.id}`} className="font-semibold text-foreground">{c.name}</Link></td>
                <td className="px-3 py-2.5">{plans[c.plan as "full"]?.nameAr ?? c.plan}</td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2">
                    <span className="h-1.5 w-20 overflow-hidden rounded-full bg-line-soft"><span className="block h-full bg-brand" style={{ width: `${((c.stats?.messages_30d ?? 0) * 100) / max}%` }} /></span>
                    <span className="tabular-nums">{fmt.number(c.stats?.messages_30d ?? 0)}</span>
                  </span>
                </td>
                <td className="px-3 py-2.5 tabular-nums">{fmt.number(c.stats?.contacts ?? 0)}</td>
                <td className="px-3 py-2.5 tabular-nums">{c.stats?.active_users ?? 0}</td>
                <td className="px-3 py-2.5 tabular-nums">{fmt.number(c.stats?.open_cards ?? 0)}</td>
                <td className="px-3 py-2.5 text-gray-600">{c.stats?.last_login ? fmt.relativeTime(new Date(c.stats.last_login)) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
