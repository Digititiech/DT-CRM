import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { withActor } from "@/db/client";
import { getDates } from "@/lib/dates-server";
import { requireSettings } from "@/lib/guard";
import { accessList } from "@/lib/privacy/access";
import { chatViews } from "@/lib/privacy/log";

const tone = { all: "bg-amber-100 text-amber-900", numbers: "bg-blue-100 text-blue-800", own: "bg-green-100 text-green-800", none: "bg-line-soft text-gray-700" } as const;

/** Who reads whose chats in this company, and who opened a chat that is not their customer's. */
export default async function Privacy({ searchParams }: { searchParams: Promise<{ user?: string; before?: string }> }) {
  const u = await requireSettings("users");
  const a = actorOf(u);
  const sp = await searchParams;
  const t = await getTranslations("settings.privacy");
  const tt = await getTranslations("settings.team");
  const dt = await getDates();
  const [people, views] = await Promise.all([withActor(a, (tx) => accessList(tx, u.companyId, u.companyFeatures)), chatViews(a, { userId: sp.user, before: Number(sp.before) || null })]);
  const card = "rounded-[14px] border border-line bg-surface";
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <section aria-labelledby="who" className={card}>
        <div className="px-4 pt-4">
          <h2 id="who" className="font-bold">{t("who")}</h2>
          <p className="text-sm text-muted">{t("whoHelp")}</p>
        </div>
        <ul className="mt-3">
          {people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line-soft px-4 py-3">
              <Link href={`/settings/users/${p.id}`} className="min-w-40 flex-1 font-semibold hover:text-brand hover:underline">{p.name}</Link>
              <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${tone[p.chats]}`}>{tt(`chats_${p.chats}`)}</span>
              <span className="text-xs text-muted">{p.role === "agent" ? (p.allCustomers ? tt("seesAll") : tt("seesOwn")) : t("isAdmin")}</span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="views" className={card}>
        <div className="flex flex-wrap items-end gap-3 px-4 pt-4">
          <div className="min-w-60 flex-1">
            <h2 id="views" className="font-bold">{t("views")}</h2>
            <p className="text-sm text-muted">{t("viewsHelp")}</p>
          </div>
          <form className="flex items-center gap-2 text-sm">
            <select name="user" defaultValue={sp.user ?? ""} aria-label={t("person")} className="h-9 rounded-[10px] border border-line bg-surface px-2">
              <option value="">{t("everyone")}</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button className="h-9 rounded-[10px] border border-line px-3 font-semibold">{t("show")}</button>
          </form>
        </div>
        {views.length === 0 && <p className="px-4 py-6 text-center text-sm text-muted">{t("noViews")}</p>}
        <ul className="mt-3">
          {views.map((v) => (
            <li key={v.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-t border-line-soft px-4 py-3 text-sm">
              <span className="min-w-52 flex-1">
                {t.rich("line", {
                  who: v.actor ?? t("platformTeam"), customer: v.customer ?? (v.phone ? `\u2066+${v.phone}\u2069` : t("deletedCustomer")), owner: v.owner ?? t("formerOwner"),
                  b: (c) => <strong className="font-semibold">{c}</strong>,
                })}
              </span>
              <time className="text-xs text-subtle">{dt.at(v.at)}</time>
            </li>
          ))}
        </ul>
        {views.length === 50 && <p className="border-t border-line-soft px-4 py-3 text-sm"><Link href={`/settings/privacy?${new URLSearchParams({ ...(sp.user ? { user: sp.user } : {}), before: String(views[49].id) })}`} className="font-semibold text-brand hover:underline">{t("older")}</Link></p>}
      </section>
    </div>
  );
}
