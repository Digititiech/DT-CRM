import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Icon } from "@/components/icons";
import { actorOf } from "@/lib/auth";
import { companyHas } from "@/lib/permissions/features";
import { abilities, requireSettings } from "@/lib/guard";
import { DATE_SOURCES, eventDef, partOf } from "@/lib/flows/registry";
import { walkSteps } from "@/lib/flows/types";
import { PRESETS } from "@/lib/flows/presets";
import { flowSettings, listFlows } from "@/lib/flows/service";
import { FlowToggle, NewFlow, SettingsPanel } from "./list-controls";

/** Advanced automation: the company's flows, starting examples and the shared switches. */
export default async function FlowsPage() {
  const user = await requireSettings("flows");
  const actor = actorOf(user);
  const ab = abilities(user);
  const [t, fmt, locale, flows, settings] = [await getTranslations("flows"), await getFormatter(), await getLocale(), await listFlows(actor), await flowSettings(actor)];
  const dt = await getDates();
  const en = locale === "en";
  const write = ab.can("flows", "write");
  const publish = write && ab.extra("flows", "publish");
  const startOf = (f: (typeof flows)[number]) => {
    const tr = f.draft.trigger;
    if (tr.kind === "event") return eventDef(tr.event)?.[en ? "en" : "ar"];
    if (tr.kind === "schedule") return `${t(tr.freq)} · ${tr.time}`;
    if (tr.kind === "date") return DATE_SOURCES[tr.source][en ? "en" : "ar"];
    return t("k_manual");
  };
  return (
    <div className="flex min-w-0 max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-[22px] font-bold">{t("title")}</h1>
        {write && <NewFlow preset={null} label={t("new")} primary />}
      </div>
      <p className="max-w-2xl text-sm text-muted">{t("help")}</p>
      {settings.paused && <p role="status" className="rounded-xl bg-amber-100 px-4 py-3 text-sm font-semibold text-amber-900">{t("pausedBanner")}</p>}

      {flows.length === 0 ? (
        <p className="rounded-[14px] border border-dashed border-line p-6 text-center text-sm text-muted">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {flows.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-[14px] border border-line bg-surface px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <Link href={`/settings/flows/${f.id}`} className="font-semibold hover:text-brand">{f.name}</Link>
                <span className="text-xs text-subtle">
                  {startOf(f)} · {f.version ? t("version", { n: f.version }) : t("draft")} · {t("runsN", { n: fmt.number(f.runs) })}
                  {f.going > 0 && <> · {t("goingN", { n: fmt.number(f.going) })}</>}
                </span>
                {f.active && f.nextRunAt && <span className="text-xs text-subtle">{t("next", { when: dt.at(f.nextRunAt) })}</span>}
                {f.pausedReason && <span className="text-xs font-semibold text-warn">{t(f.pausedReason === "loop" ? "loop" : "finished")}</span>}
                {f.failed > 0 && <Link href={`/settings/flows/${f.id}?tab=runs&status=failed`} className="self-start text-xs font-semibold text-danger underline">{t("failedN", { n: fmt.number(f.failed) })}</Link>}
              </div>
              {f.version ? <FlowToggle id={f.id} on={f.active} disabled={!publish} name={f.name} /> : <span className="rounded-full bg-line-soft px-2.5 py-1 text-xs text-muted">{t("draft")}</span>}
            </li>
          ))}
        </ul>
      )}

      {write && (
        <section className="flex flex-col gap-2">
          <h2 className="font-bold">{t("startFrom")}</h2>
          <p className="text-sm text-muted">{t("startHelp")}</p>
          <ul className="divide-y divide-line-soft rounded-[14px] border border-line bg-surface">
            {PRESETS.filter((p) => (!p.finance || companyHas(user.companyFeatures, "finance")) && (!p.time || companyHas(user.companyFeatures, "flows_time")) && [...walkSteps(p.def.steps)].every((x) => { const part = partOf(x.type); return !part || companyHas(user.companyFeatures, part); })).map((p) => (
              <li key={p.key}><NewFlow preset={p.key} label={en ? p.en : p.ar} help={en ? p.descEn : p.descAr} /></li>
            ))}
          </ul>
        </section>
      )}
      <SettingsPanel initial={settings} disabled={!publish} />
      {ab.can("automations") && (
        <p className="flex items-center gap-1.5 text-sm text-muted">
          <Icon name="automations" size={16} />
          <span>{t("classic")} <Link href="/settings/automations" className="text-brand underline">{t("classicLink")}</Link></span>
        </p>
      )}
    </div>
  );
}
