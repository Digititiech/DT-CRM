import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireSettings } from "@/lib/guard";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { auditEntries } from "@/lib/reports/service";


/** Audit log: who did what and when, newest first, with filters. Company admins only (layout). */
export default async function Audit({ searchParams }: { searchParams: Promise<{ entity?: string; user?: string; before?: string }> }) {
  const u = await requireSettings("company");
  const a = actorOf(u);
  const t = await getTranslations("settings.audit");
  const dt = await getDates();
  const sp = await searchParams;
  const before = Number(sp.before) || null;
  const [rows, { people, entities }] = await Promise.all([
    auditEntries(a, { entity: sp.entity, userId: sp.user, before, limit: 100 }),
    withActor(a, async (tx) => ({
      people: await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).orderBy(asc(s.user.name)),
      entities: (await tx.selectDistinct({ e: s.auditLog.entity }).from(s.auditLog).orderBy(asc(s.auditLog.entity))).map((x) => x.e),
    })),
  ]);
  const ent = (e: string) => (t.has(`entities.${e}`) ? t(`entities.${e}` as "entities.contact") : e);
  const qs = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ entity: sp.entity, user: sp.user, ...extra })) if (v) p.set(k, v);
    return `/settings/audit?${p}`;
  };
  const summary = (d: Record<string, unknown>) =>
    Object.entries(d)
      .filter(([, v]) => v != null && v !== "")
      .slice(0, 4)
      .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`.slice(0, 80))
      .join(" · ");
  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <form className="flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col gap-1">
          {t("entity")}
          <select name="entity" defaultValue={sp.entity ?? ""} className="h-9 rounded-[10px] border border-line bg-white px-2">
            <option value="">{t("all")}</option>
            {entities.map((e) => <option key={e} value={e}>{ent(e)}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {t("user")}
          <select name="user" defaultValue={sp.user ?? ""} className="h-9 rounded-[10px] border border-line bg-white px-2">
            <option value="">{t("all")}</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <button className="h-9 rounded-[10px] bg-brand px-4 font-semibold text-brand-ink">{t("apply")}</button>
      </form>
      <div className="overflow-x-auto rounded-[14px] border border-line bg-white">
        <table className="stack w-full text-sm">
          <thead className="bg-line-soft text-muted">
            <tr>
              <th className="px-3 py-2 text-start font-semibold">{t("when")}</th>
              <th className="px-3 py-2 text-start font-semibold">{t("user")}</th>
              <th className="px-3 py-2 text-start font-semibold">{t("what")}</th>
              <th className="px-3 py-2 text-start font-semibold">{t("details")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={4} className="px-3 py-6 text-muted">{t("empty")}</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line-soft align-top">
                <td data-label={t("when")} className="whitespace-nowrap px-3 py-2 tabular-nums">{dt.at(r.at)}</td>
                <td data-label={t("user")} className="px-3 py-2">{r.actor ?? t("system")}</td>
                <td data-label={t("what")} className="px-3 py-2"><span className="font-semibold">{ent(r.entity)}</span> · <span dir="ltr">{r.action.replace(/[._]/g, " ")}</span></td>
                <td className="max-w-[380px] break-words px-3 py-2 text-xs text-muted" dir="auto">{summary(r.data ?? {})}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 100 && <Link href={qs({ before: String(rows[rows.length - 1].id) })} className="self-start text-sm font-semibold text-brand">{t("older")}</Link>}
    </div>
  );
}
