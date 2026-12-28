import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { conversationReport, customerReport, overviewReport, rangeFrom, teamReport, workflowReport, type ReportFilter } from "@/lib/reports/analytics";
import { listTypes, userNames } from "@/lib/work/service";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { ne } from "drizzle-orm";
import { DateInput } from "@/components/date-input";
import { isoToDmy } from "@/lib/dmy";
import { AutoFilter } from "@/components/auto-filter";
import { Columns, HeatGrid, Lines, STATUS } from "@/components/charts/charts";
import { TableCard } from "@/components/charts/table-card";

const TABS = ["overview", "work", "customers", "chats", "team"] as const;
type Tab = (typeof TABS)[number];

/** A headline number with the change from the period before (arrow + words, never color alone). */
function Kpi({ label, value, now, before, goodWhen = "up", fmtPct, vsLabel, unit }: { label: string; value: string; now: number | null; before: number | null; goodWhen?: "up" | "down"; fmtPct: (n: number) => string; vsLabel: string; unit?: string }) {
  let delta: React.ReactNode = <span className="text-gray-500">{now == null && before == null ? vsLabel : `${vsLabel}: —`}</span>;
  if (now != null && before != null && before > 0) {
    const ch = (now - before) / before;
    const good = goodWhen === "up" ? ch > 0 : ch < 0;
    const flat = Math.abs(ch) < 0.005;
    delta = (
      <span className={flat ? "text-gray-500" : good ? "text-emerald-700" : "text-red-700"}>
        <span aria-hidden="true">{flat ? "→" : ch > 0 ? "▲" : "▼"}</span> {fmtPct(Math.abs(ch))} <span className="text-gray-500">{vsLabel}</span>
      </span>
    );
  } else if (now != null && before === 0 && now > 0) delta = <span className="text-gray-500">{vsLabel}: 0</span>;
  return (
    <div className="rounded-[14px] border border-line bg-surface p-4">
      <div className="text-[13px] text-gray-600">{label}</div>
      <div className="mt-1 text-[28px] font-bold leading-tight tabular-nums">
        {value}
        {unit && <span className="ms-1 text-sm font-semibold text-gray-500">{unit}</span>}
      </div>
      <div className="mt-1 text-xs">{delta}</div>
    </div>
  );
}

function Card({ title, help, children, className = "" }: { title: string; help?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-[14px] border border-line bg-surface p-4 ${className}`}>
      <h2 className="font-bold">{title}</h2>
      {help && <p className="mb-3 text-xs text-muted">{help}</p>}
      {!help && <div className="mb-3" />}
      {children}
    </section>
  );
}

/** Ranked horizontal bars with the value written beside each (no legend needed). */
function HBars({ rows, color = "#257de0", fmt, empty }: { rows: { label: string; n: number; sub?: string }[]; color?: string; fmt: (n: number) => string; empty: string }) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="text-sm">
          <div className="mb-1 flex items-baseline gap-2">
            <span className="flex-1 truncate" dir="auto">{r.label}</span>
            {r.sub && <span className="text-xs text-gray-500">{r.sub}</span>}
            <span className="font-semibold tabular-nums">{fmt(r.n)}</span>
          </div>
          <div className="h-2 rounded-full bg-line-soft">
            <div className="h-2 rounded-full" style={{ width: `${Math.max(2, (r.n / max) * 100)}%`, background: color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Won / lost / abandoned of one workflow as one bar, with 2px gaps and named parts. */
function Outcome({ won, lost, abandoned, labels, fmt }: { won: number; lost: number; abandoned: number; labels: { won: string; lost: string; abandoned: string }; fmt: (n: number) => string }) {
  const total = won + lost + abandoned;
  if (!total) return <div className="h-2.5 rounded-full bg-line-soft" />;
  const parts = [
    { k: "won", n: won, c: STATUS.won, l: labels.won },
    { k: "lost", n: lost, c: STATUS.lost, l: labels.lost },
    { k: "abandoned", n: abandoned, c: STATUS.abandoned, l: labels.abandoned },
  ].filter((p) => p.n > 0);
  return (
    <div className="flex h-2.5 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.l} ${fmt(p.n)}`).join("، ")}>
      {parts.map((p) => <span key={p.k} title={`${p.l}: ${fmt(p.n)}`} style={{ width: `${(p.n / total) * 100}%`, background: p.c }} />)}
    </div>
  );
}

/** Manager reports: overview, workflows, customers, conversations and the team, with one filter row. */
export default async function Reports({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireFeature("reports");
  if (user.role === "agent") redirect("/");
  const sp = await searchParams;
  const t = await getTranslations("reports");
  const tw = await getTranslations("work");
  const fmt = await getFormatter();
  const locale = await getLocale();
  const a = actorOf(user);
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : "overview";
  const range = rangeFrom({ range: sp.range, from: sp.range === "custom" || !sp.range ? sp.from : undefined, to: sp.range === "custom" || !sp.range ? sp.to : undefined });
  const [types, people, numbers] = await Promise.all([
    listTypes(a),
    userNames(a),
    withActor(a, (tx) => tx.select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label }).from(s.whatsappNumber).where(ne(s.whatsappNumber.status, "archive"))),
  ]);
  const f: ReportFilter = {
    from: range.from,
    to: range.to,
    employee: people.some((p) => p.id === sp.employee) ? sp.employee! : null,
    typeKey: types.some((x) => x.key === sp.type) ? sp.type! : null,
    numberId: numbers.some((n) => n.id === sp.number) ? sp.number! : null,
  };
  const n = (x: number | null | undefined) => fmt.number(x ?? 0);
  const pct = (x: number) => fmt.number(x, { style: "percent", maximumFractionDigits: 0 });
  const label = (ar: string, en: string) => (locale === "en" ? en : ar);
  const vs = t("vsBefore");
  const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(d);
  const lastDay = ymd(new Date(range.to.getTime() - 1));
  const firstDay = ymd(range.from);
  const periodText = firstDay === lastDay ? isoToDmy(firstDay) : `${isoToDmy(firstDay)} – ${isoToDmy(lastDay)}`;
  const keep = (over: Record<string, string | null>) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
    for (const [k, v] of Object.entries(over)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    return `/reports?${p}`;
  };
  const sel = "h-9 rounded-[10px] border border-line bg-surface px-2 text-[13px]";
  const csv = `${t("csv")}`;
  const mins = (m: number | null) => (m == null ? "—" : m < 60 ? t("minutes", { n: m }) : m < 1440 ? t("hours", { n: Math.round((m / 60) * 10) / 10 }) : t("days", { n: Math.round((m / 1440) * 10) / 10 }));
  const dayNames = [0, 1, 2, 3, 4, 5, 6].map((d) => fmt.dateTime(new Date(Date.UTC(2026, 0, 4 + d, 12)), { weekday: "short", timeZone: "UTC" }));

  return (
    <div className="flex max-w-7xl flex-col gap-5 px-4 py-6 md:px-8">
      <header className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <p className="text-sm text-gray-600"><bdi dir="ltr">{periodText}</bdi></p>
        </div>
      </header>

      <nav aria-label={t("title")} className="flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((k) => (
          <Link key={k} href={keep({ tab: k === "overview" ? null : k })} aria-current={tab === k ? "page" : undefined} className={`whitespace-nowrap border-b-2 px-3.5 py-2.5 text-sm ${tab === k ? "border-brand font-semibold text-brand" : "border-transparent text-gray-600 hover:text-foreground"}`}>
            {t(`tab_${k}`)}
          </Link>
        ))}
      </nav>

      <AutoFilter path="/reports" className="flex flex-wrap items-center gap-2">
        {tab !== "overview" && <input type="hidden" name="tab" value={tab} />}
        <select name="range" defaultValue={range.key === "30d" && !sp.range ? "" : range.key} aria-label={t("period")} className={sel}>
          <option value="">{t("period")}: {t("r_30d")}</option>
          {(["today", "yesterday", "7d", "90d", "month", "lastmonth", "year", "custom"] as const).map((k) => <option key={k} value={k}>{t("period")}: {t(`r_${k}`)}</option>)}
        </select>
        {range.key === "custom" || sp.range === "custom" ? (
          <span className="flex items-center gap-1.5 rounded-[10px] border border-line bg-surface px-2 text-[13px]">
            <span className="text-muted">{t("from")}</span>
            <DateInput key={`f${ymd(range.from)}`} name="from" defaultValue={ymd(range.from)} label={t("from")} calendarLabel={t("calendar")} />
            <span className="text-muted">{t("to")}</span>
            <DateInput key={`t${lastDay}`} name="to" defaultValue={lastDay} label={t("to")} calendarLabel={t("calendar")} />
          </span>
        ) : null}
        {tab !== "customers" && (
          <select name="employee" defaultValue={f.employee ?? ""} aria-label={t("employee")} className={sel}>
            <option value="">{t("employee")}: {t("everyone")}</option>
            {people.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{t("employee")}: {p.name}</option>)}
          </select>
        )}
        {tab === "customers" && (
          <select name="employee" defaultValue={f.employee ?? ""} aria-label={t("owner")} className={sel}>
            <option value="">{t("owner")}: {t("everyone")}</option>
            {people.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{t("owner")}: {p.name}</option>)}
          </select>
        )}
        {(tab === "overview" || tab === "work" || tab === "team") && (
          <select name="type" defaultValue={f.typeKey ?? ""} aria-label={t("workflow")} className={sel}>
            <option value="">{t("workflow")}: {t("all")}</option>
            {types.map((x) => <option key={x.key} value={x.key}>{t("workflow")}: {label(x.nameAr, x.nameEn)}</option>)}
          </select>
        )}
        {(tab === "overview" || tab === "chats" || tab === "team") && numbers.length > 1 && (
          <select name="number" defaultValue={f.numberId ?? ""} aria-label={t("number")} className={sel}>
            <option value="">{t("number")}: {t("all")}</option>
            {numbers.map((x) => <option key={x.id} value={x.id}>{t("number")}: {x.label}</option>)}
          </select>
        )}
        {(sp.range || sp.employee || sp.type || sp.number) && <Link href={keep({ range: null, from: null, to: null, employee: null, type: null, number: null })} className="text-[13px] text-muted underline">{t("clear")}</Link>}
      </AutoFilter>

      {tab === "overview" && <Overview f={f} />}
      {tab === "work" && <WorkTab f={f} />}
      {tab === "customers" && <CustomersTab f={f} />}
      {tab === "chats" && <ChatsTab f={f} />}
      {tab === "team" && <TeamTab f={f} />}
    </div>
  );

  async function Overview({ f }: { f: ReportFilter }) {
    const r = await overviewReport(a, f);
    const k = r.now, b = r.before;
    const closed = k.won + k.lost + k.abandoned, closedB = b.won + b.lost + b.abandoned;
    const rate = closed ? k.won / closed : null, rateB = closedB ? b.won / closedB : null;
    return (
      <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label={t("k_newCustomers")} value={n(k.new_customers)} now={k.new_customers} before={b.new_customers} fmtPct={pct} vsLabel={vs} />
          <Kpi label={t("k_inbound")} value={n(k.inbound)} now={k.inbound} before={b.inbound} fmtPct={pct} vsLabel={vs} />
          <Kpi label={t("k_firstReply")} value={mins(k.first_reply_min)} now={k.first_reply_min} before={b.first_reply_min} goodWhen="down" fmtPct={pct} vsLabel={vs} />
          <Kpi label={t("k_cards")} value={n(k.created)} now={k.created} before={b.created} fmtPct={pct} vsLabel={vs} />
          <Kpi label={t("k_won")} value={n(k.won)} now={k.won} before={b.won} fmtPct={pct} vsLabel={vs} />
          <Kpi label={t("k_lost")} value={n(k.lost + k.abandoned)} now={k.lost + k.abandoned} before={b.lost + b.abandoned} goodWhen="down" fmtPct={pct} vsLabel={vs} />
          <Kpi label={t("k_winRate")} value={rate == null ? "—" : pct(rate)} now={rate} before={rateB} fmtPct={pct} vsLabel={vs} />
          <Kpi label={t("k_closeDays")} value={k.close_days == null ? "—" : n(k.close_days)} unit={k.close_days == null ? undefined : t("daysUnit")} now={k.close_days} before={b.close_days} goodWhen="down" fmtPct={pct} vsLabel={vs} />
        </div>
        <Card title={t("trendTitle")} help={t(`unit_${r.unit}`)}>
          <Lines unit={r.unit} locale={locale} series={[{ label: t("k_newCustomers"), data: r.trend.customers }, { label: t("k_cards"), data: r.trend.cards }, { label: t("k_inbound"), data: r.trend.inbound }]} />
        </Card>
      </>
    );
  }

  async function WorkTab({ f }: { f: ReportFilter }) {
    const r = await workflowReport(a, f);
    const st = types.find((x) => x.key === r.stageType);
    const lbl = { won: tw("statuses.won"), lost: tw("statuses.lost"), abandoned: tw("statuses.abandoned") };
    return (
      <>
        <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {r.byType.map((x) => {
            const closed = x.won + x.lost + x.abandoned;
            return (
              <div key={x.key} className="rounded-[14px] border border-line bg-surface p-4">
                <div className="flex items-baseline gap-2">
                  <h2 className="flex-1 font-bold">{label(x.name_ar, x.name_en)}</h2>
                  <Link href={`/work?type=${x.key}`} className="text-xs text-brand">{t("openBoard")}</Link>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div><dt className="text-xs text-gray-600">{t("created")}</dt><dd className="text-lg font-bold tabular-nums">{n(x.created)}</dd></div>
                  <div><dt className="text-xs text-gray-600">{t("openNow")}</dt><dd className="text-lg font-bold tabular-nums">{n(x.open_now)}</dd></div>
                  <div><dt className="text-xs text-gray-600">{t("k_winRate")}</dt><dd className="text-lg font-bold tabular-nums">{closed ? pct(x.won / closed) : "—"}</dd></div>
                </dl>
                <div className="mt-3"><Outcome won={x.won} lost={x.lost} abandoned={x.abandoned} labels={lbl} fmt={n} /></div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-600">
                  <span><span className="me-1 inline-block h-2 w-2 rounded-sm" style={{ background: STATUS.won }} />{lbl.won} {n(x.won)}</span>
                  <span><span className="me-1 inline-block h-2 w-2 rounded-sm" style={{ background: STATUS.lost }} />{lbl.lost} {n(x.lost)}</span>
                  {x.abandoned > 0 && <span><span className="me-1 inline-block h-2 w-2 rounded-sm" style={{ background: STATUS.abandoned }} />{lbl.abandoned} {n(x.abandoned)}</span>}
                  {x.stale > 0 && <span className="text-amber-800">⏱ {t("staleN", { n: x.stale })}</span>}
                  {x.close_days != null && <span>{t("avgClose", { n: x.close_days })}</span>}
                </div>
              </div>
            );
          })}
        </section>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={t("stagesTitle", { name: st ? label(st.nameAr, st.nameEn) : "" })} help={t("stagesHelp")}>
            <HBars fmt={n} empty={t("empty")} rows={r.stages.map((x) => ({ label: label(x.nameAr, x.nameEn), n: x.n, sub: x.stale ? t("staleN", { n: x.stale }) : undefined }))} />
          </Card>
          <Card title={t("reasonsTitle")} help={t("reasonsHelp")}>
            <HBars fmt={n} color={STATUS.lost} empty={t("empty")} rows={r.reasons.map((x) => ({ label: x.reason, n: x.n, sub: tw(`statuses.${x.status as "lost"}`) }))} />
          </Card>
          <Card title={t("createdTitle")} help={t(`unit_${r.unit}`)}>
            <Columns data={r.created} unit={r.unit} label={t("created")} locale={locale} />
          </Card>
          <Card title={t("wonTitle")} help={t(`unit_${r.unit}`)}>
            <Columns data={r.won} unit={r.unit} label={tw("statuses.won")} locale={locale} color={STATUS.won} />
          </Card>
        </div>
        <TableCard
          title={t("byEmployee")}
          help={t("byEmployeeHelp")}
          csvName={`cards-by-employee-${ymd(range.from)}`}
          csvLabel={csv}
          empty={t("empty")}
          numeric={[1, 2, 3, 4, 5, 6, 7]}
          head={[t("employee"), t("openNow"), t("stale"), t("created"), tw("statuses.won"), t("lostAbandoned"), t("k_winRate"), t("k_closeDays")]}
          rows={r.byEmployee.map((x) => [x.name, x.open_now, x.stale, x.created, x.won, x.lost, x.won + x.lost ? pct(x.won / (x.won + x.lost)) : "—", x.close_days ?? "—"])}
        />
      </>
    );
  }

  async function CustomersTab({ f }: { f: ReportFilter }) {
    const r = await customerReport(a, f);
    const tot = r.totals;
    return (
      <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label={t("c_total")} value={n(tot.total)} now={null} before={null} fmtPct={pct} vsLabel={t("rightNow")} />
          <Kpi label={t("c_active30")} value={n(tot.active30)} now={null} before={null} fmtPct={pct} vsLabel={tot.total ? pct(tot.active30 / tot.total) : "—"} />
          <Kpi label={t("c_unowned")} value={n(tot.unowned)} now={null} before={null} fmtPct={pct} vsLabel={t("rightNow")} />
          <Kpi label={t("c_dnd")} value={n(tot.dnd)} now={null} before={null} fmtPct={pct} vsLabel={t("rightNow")} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={t("newCustomersTitle")} help={t(`unit_${r.unit}`)}>
            <Columns data={r.newPer} unit={r.unit} label={t("k_newCustomers")} locale={locale} />
          </Card>
          <Card title={t("bySource")} help={t("bySourceHelp")}>
            <HBars fmt={n} empty={t("empty")} rows={r.bySource.map((x) => ({ label: x.source === "—" ? t("unknownSource") : x.source.startsWith("form:") ? `${t("source_form")}: ${x.source.slice(5)}` : t.has(`source_${x.source}`) ? t(`source_${x.source}` as "source_ghl") : x.source, n: x.n }))} />
          </Card>
          <Card title={t("byTag")}>
            <HBars fmt={n} color="#00b894" empty={t("empty")} rows={r.byTag.map((x) => ({ label: x.tag, n: x.n }))} />
          </Card>
          <TableCard
            title={t("byOwner")}
            csvName={`customers-by-owner-${ymd(range.from)}`}
            csvLabel={csv}
            empty={t("empty")}
            numeric={[1, 2, 3]}
            head={[t("owner"), t("c_total"), t("c_new"), t("c_active30")]}
            rows={r.byOwner.map((x) => [x.name === "—" ? t("noOwner") : x.name, x.total, x.fresh, x.active30])}
          />
        </div>
      </>
    );
  }

  async function ChatsTab({ f }: { f: ReportFilter }) {
    const r = await conversationReport(a, f);
    const total = r.reply.buckets.reduce((x, y) => x + y, 0);
    const bucketNames = [t("b_5"), t("b_30"), t("b_120"), t("b_1440"), t("b_more")];
    return (
      <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label={t("k_firstReply")} value={mins(r.reply.median)} now={null} before={null} fmtPct={pct} vsLabel={t("medianOf", { n: n(r.reply.n) })} />
          <Kpi label={t("k_inbound")} value={n(r.inbound.reduce((x, y) => x + y.n, 0))} now={null} before={null} fmtPct={pct} vsLabel={periodText} />
          <Kpi label={t("k_outbound")} value={n(r.outbound.reduce((x, y) => x + y.n, 0))} now={null} before={null} fmtPct={pct} vsLabel={periodText} />
          <Kpi label={t("k_waiting")} value={n(r.waiting?.n)} now={null} before={null} fmtPct={pct} vsLabel={t("over1h", { n: n(r.waiting?.over1h) })} />
        </div>
        <Card title={t("messagesTitle")} help={t(`unit_${r.unit}`)}>
          <Lines unit={r.unit} locale={locale} series={[{ label: t("k_inbound"), data: r.inbound }, { label: t("k_outbound"), data: r.outbound }]} />
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={t("replyTitle")} help={t("replyHelp")}>
            <HBars fmt={(x) => `${n(x)} · ${total ? pct(x / total) : "—"}`} empty={t("empty")} rows={r.reply.n ? r.reply.buckets.map((x, i) => ({ label: bucketNames[i], n: x })) : []} />
          </Card>
          <Card title={t("heatTitle")} help={t("heatHelp")}>
            <HeatGrid cells={r.heat} dayNames={dayNames} locale={locale} label={t("heatTitle")} />
          </Card>
        </div>
        <TableCard
          title={t("byNumber")}
          csvName={`messages-by-number-${ymd(range.from)}`}
          csvLabel={csv}
          empty={t("empty")}
          numeric={[1, 2, 3]}
          head={[t("number"), t("k_inbound"), t("k_outbound"), t("customersWrote")]}
          rows={r.byNumber.map((x) => [x.label, x.inb, x.outb, x.customers])}
        />
      </>
    );
  }

  async function TeamTab({ f }: { f: ReportFilter }) {
    const r = await teamReport(a, f);
    return (
      <>
        <Card title={t("teamSent")} help={t("teamSentHelp")}>
          <HBars fmt={n} empty={t("empty")} rows={[...r].sort((x, y) => y.sent - x.sent).filter((x) => x.sent > 0).slice(0, 12).map((x) => ({ label: x.name, n: x.sent, sub: x.reply != null ? t("replyIn", { t: mins(x.reply) }) : undefined }))} />
        </Card>
        <TableCard
          title={t("teamTitle")}
          help={t("teamHelp")}
          csvName={`team-${ymd(range.from)}`}
          csvLabel={csv}
          empty={t("empty")}
          numeric={[1, 2, 3, 4, 5, 6, 7, 8]}
          head={[t("employee"), t("t_sent"), t("t_chats"), t("k_firstReply"), tw("statuses.won"), t("lostAbandoned"), t("openNow"), t("t_tasksDone"), t("t_tasksLate")]}
          rows={r.map((x) => [x.name, x.sent, x.chats, mins(x.reply), x.won, x.lost, x.open_now, x.tasks_done, x.tasks_late])}
        />
      </>
    );
  }
}
