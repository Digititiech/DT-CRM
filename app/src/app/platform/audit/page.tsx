import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { platformAudit } from "@/lib/platform/stats";
import { canPlatform } from "@/lib/platform/staff";

/** Everything the platform team did, entering companies included. */
export default async function PlatformAudit({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const u = (await getSessionUser())!;
  const me = { id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions };
  if (!canPlatform(me, "audit")) redirect("/platform");
  const t = await getTranslations("platform.audit");
  const fmt = await getFormatter();
  const before = Number((await searchParams).before) || null;
  const [rows, companies, people] = await Promise.all([
    platformAudit(me, before),
    getDb().select({ id: s.company.id, name: s.company.name }).from(s.company),
    getDb().select({ id: s.user.id, name: s.user.name }).from(s.user),
  ]);
  const cname = new Map(companies.map((c) => [c.id, c.name]));
  const pname = new Map(people.map((p) => [p.id, p.name]));
  return (
    <div className="flex max-w-5xl flex-col gap-4 px-4 py-6 md:px-8">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
        <table className="w-full text-sm">
          <thead className="bg-line-soft text-xs text-gray-600">
            <tr>
              <th className="px-3 py-2.5 text-start font-semibold">{t("when")}</th>
              <th className="px-3 py-2.5 text-start font-semibold">{t("who")}</th>
              <th className="px-3 py-2.5 text-start font-semibold">{t("company")}</th>
              <th className="px-3 py-2.5 text-start font-semibold">{t("what")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-muted">{t("empty")}</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line-soft">
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{fmt.dateTime(new Date(r.at), { dateStyle: "short", timeStyle: "short" })}</td>
                <td className="px-3 py-2.5">{r.actor_user_id ? (pname.get(r.actor_user_id) ?? r.actor_user_id) : t("system")}</td>
                <td className="px-3 py-2.5">{r.company_id ? <Link href={`/platform/companies/${r.company_id}`}>{cname.get(r.company_id) ?? "—"}</Link> : "—"}</td>
                <td className="px-3 py-2.5">{t.has(`actions.${r.action.replace("platform.", "")}`) ? t(`actions.${r.action.replace("platform.", "")}` as "actions.entered") : r.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 100 && <Link href={`/platform/audit?before=${rows[rows.length - 1].id}`} className="self-start text-sm font-semibold">{t("older")}</Link>}
    </div>
  );
}
