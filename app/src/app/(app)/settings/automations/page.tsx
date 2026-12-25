import { installStarterAction } from "./actions";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { listRules, recentJobs } from "@/lib/automation/rules";
import { Icon } from "@/components/icons";
import { RuleToggle } from "./rule-toggle";
import { getRouting } from "@/lib/settings/company";

const k = (x: string) => x.replace(/\./g, "_");

/** Automations list from the design: built-in rules, the company's rules, recent runs. */
export default async function Automations() {
  const user = await requireFeature("automations");
  const actor = actorOf(user);
  const t = await getTranslations("automation");
  const fmt = await getFormatter();
  const canWrite = abilities(user).can("automations", "write") && user.role === "admin";
  const [rules, jobs, routing] = await Promise.all([listRules(actor), recentJobs(actor, 25), getRouting(actor)]);
  const ruleName = new Map(rules.map((r) => [r.id, r.name]));
  return (
    <div className="flex min-w-0 flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-[22px] font-bold">{t("title")}</h1>
        {canWrite && user.role === "admin" && (
          <form action={installStarterAction}>
            <button className="h-10 rounded-[10px] border border-line bg-surface px-4 text-sm font-semibold">{t("starter")}</button>
          </form>
        )}
        {canWrite && (
          <Link href="/settings/automations/new" className="flex h-10 items-center gap-1.5 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">
            <Icon name="plus" size={16} />
            {t("new")}
          </Link>
        )}
      </div>
      <p className="max-w-3xl text-sm text-gray-600">{t("help")}</p>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold text-gray-700">{t("builtIn")}</h2>
        {([["byNumber", routing.byNumber, "assign"], ["follow", routing.follow, "contacts"]] as const).map(([key, on, icon]) => (
          <div key={key} className="flex items-center gap-3 rounded-[14px] border border-line bg-surface px-4 py-3">
            <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${on ? "bg-teal-50 text-brand" : "bg-line-soft text-gray-400"}`}><Icon name={icon} size={18} /></span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold">{t(`routing_${key}`)}</span>
              <span className="text-sm text-muted">{t(`routing_${key}_help`)}</span>
            </div>
            <RuleToggle id={key} routing={key} active={on} disabled={!canWrite} label={t(`routing_${key}`)} />
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold text-gray-700">{t("rules")}</h2>
        {rules.length === 0 && <p className="rounded-[14px] border border-dashed border-line p-6 text-center text-sm text-muted">{t("none")}</p>}
        {rules.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-surface px-4 py-3">
            <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${r.active ? "bg-amber-50 text-amber-600" : "bg-line-soft text-gray-400"}`}><Icon name="automations" size={18} /></span>
            <div className="flex min-w-0 flex-1 flex-col">
              <Link href={`/settings/automations/${r.id}`} className="font-semibold text-foreground hover:text-brand">{r.name}</Link>
              <span className="text-xs text-gray-500">
                {t(`triggers.${k(r.trigger)}` as "triggers.form_submitted")} · {t("runs", { n: fmt.number(r.runs) })} · {r.lastRunAt ? t("lastRun", { when: fmt.relativeTime(r.lastRunAt) }) : t("never")}
              </span>
            </div>
            <RuleToggle id={r.id} active={r.active} disabled={!canWrite} />
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-bold text-gray-700">{t("recent")}</h2>
        <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
          {jobs.length === 0 && <p className="p-6 text-center text-sm text-muted">{t("noRuns")}</p>}
          {jobs.map((j) => (
            <details key={j.id} className="border-t border-line-soft px-4 py-2.5 text-sm first:border-t-0">
              <summary className="flex cursor-pointer items-center gap-3">
                <span className={`rounded-md px-2 py-0.5 text-xs ${j.status === "done" ? "bg-green-100 text-green-800" : j.status === "failed" ? "bg-red-100 text-red-800" : "bg-line-soft text-gray-600"}`}>{t(`status.${j.status}` as "status.done")}</span>
                <span className="flex-1">{j.ruleId ? ruleName.get(j.ruleId) : t(`triggers.${k(j.event)}` as "triggers.form_submitted")}</span>
                <span className="text-xs text-gray-500">{fmt.relativeTime(j.runAt)}</span>
              </summary>
              <pre dir="ltr" className="mt-2 whitespace-pre-wrap rounded bg-gray-50 p-2 text-xs text-gray-700">{[...(j.log ?? []), j.error ? `error: ${j.error}` : ""].filter(Boolean).join("\n") || "—"}</pre>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
