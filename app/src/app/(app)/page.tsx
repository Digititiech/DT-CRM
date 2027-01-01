import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { abilities } from "@/lib/guard";
import { homeData } from "@/lib/home";
import { userNames } from "@/lib/work/service";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { formatPhone } from "@/lib/ui/phone";
import { QR_TYPES } from "@/lib/channels";
import { syncState } from "@/lib/inbox/sync";
import { nowMs } from "@/lib/ui/time";
import { Icon } from "@/components/icons";
import { redirect } from "next/navigation";
import { guideNeeded, setupProgress } from "@/lib/getting-started";
import { SearchButton } from "@/components/shell/search-box";
import { SetupCard } from "./setup-card";
import { freshHref, newTodayByType } from "@/lib/work/fresh";

/** Home from the approved design: what needs attention today. */
export default async function Home() {
  const user = await requireUser();
  const ab = abilities(user);
  const actor = actorOf(user);
  if (user.role === "admin" && !user.companyIsDemo && !user.actingAsPlatform && !user.companyIsOperator && (await guideNeeded(actor))) redirect("/start");
  const t = await getTranslations("home");
  const fmt = await getFormatter();
  const en = (await getLocale()) === "en";
  const dt = await getDates();
  const now = new Date(nowMs());
  const [d, people, fresh, setup] = await Promise.all([homeData(actor, now), userNames(actor), newTodayByType(actor, now), user.role === "admin" && !user.companyIsDemo ? setupProgress(actor) : null]);
  const name = new Map(people.map((p) => [p.id, p.name]));
  const dubaiHour = (now.getUTCHours() + 4) % 24;
  const first = user.name.split(" ")[0];
  const down = d.numbers.filter((n) => n.status !== "connected" && n.status !== "archive");
  const isQr = (n: { type: string }) => (QR_TYPES as readonly string[]).includes(n.type);
  const late = d.numbers.filter((n) => isQr(n) && syncState(n, now) === "late");
  const days = (n: number) => (en ? `${fmt.number(n)} d` : n === 1 ? "يوم" : n === 2 ? "يومين" : `${fmt.number(n)} ${n <= 10 ? "أيام" : "يوماً"}`);
  const waitFor = (at: Date | null) => {
    if (!at) return "";
    const m = Math.max(1, Math.round((now.getTime() - at.getTime()) / 60e3));
    return m < 60 ? fmt.number(m) + (en ? " min" : " د") : m < 1440 ? fmt.number(Math.round(m / 60)) + (en ? " h" : " س") : days(Math.round(m / 1440));
  };
  const stats = [
    { label: t("stats.unread"), value: d.stats.unread, note: t("stats.unreadNote", { n: d.stats.unreadOld }), warn: d.stats.unreadOld > 0, href: "/inbox", show: ab.can("inbox") },
    { label: t("stats.mine"), value: d.stats.mine, note: t("stats.mineNote", { n: d.stats.mineLate }), warn: d.stats.mineLate > 0, href: "/work?assignee=me", show: ab.can("work") },
    { label: t("stats.today"), value: d.stats.today, note: t("stats.todayNote", { n: d.stats.yesterday }), good: d.stats.today > d.stats.yesterday, href: freshHref(fresh.rows), show: ab.can("work") },
    { label: t("stats.complaints"), value: d.stats.complaints, note: t("stats.complaintsNote"), href: "/work?type=complaint", show: ab.can("work") },
  ].filter((x) => x.show);

  return (
    <div className="flex min-w-0 flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-1 flex-col gap-1">
          <span className="text-[13px] text-gray-500">{dt.long(now)}</span>
          <h1 className="text-[26px] font-bold">{dubaiHour < 12 ? t("morning", { name: first }) : t("evening", { name: first })}</h1>
        </div>
        {ab.can("inbox") && (
          <Link href="/inbox" className="flex h-11 items-center gap-2 rounded-xl bg-brand px-4 font-semibold text-brand-ink">
            {t("openInbox")}
            {d.stats.unread > 0 && <span className="rounded-full bg-white/25 px-2 text-sm">{fmt.number(d.stats.unread)}</span>}
          </Link>
        )}
      </div>

      <SearchButton label={t("search")} className="flex h-12 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm text-subtle md:hidden">{t("search")}</SearchButton>

      {setup && <SetupCard done={setup.done} region={setup.region} open={(f) => ab.can(f, "write")} />}

      {down.map((n) => (
        <div key={n.id} role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" />
          <span className="flex-1">
            <b>{t("down", { label: n.label, since: n.lastStatusAt ? waitFor(n.lastStatusAt) : "—" })}</b> {t("downHelp")}
          </span>
          {ab.can("numbers", "write") && <Link href="/settings/numbers" className="rounded-lg bg-red-700 px-3 py-1.5 font-semibold text-white">{t("relink")}</Link>}
        </div>
      ))}

      {late.map((n) => (
        <div key={n.id} role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
          <span className="flex-1">
            <b>{n.lastSyncAt ?? n.lastStatusAt ? t("late", { label: n.label, since: waitFor(n.lastSyncAt ?? n.lastStatusAt) }) : t("lateNever", { label: n.label })}</b> {t("lateHelp")}
          </span>
          {ab.can("numbers", "write") && <Link href="/settings/numbers" className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white">{t("checkNumber")}</Link>}
        </div>
      ))}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((x) => (
          <Link key={x.label} href={x.href} className="flex flex-col gap-1 rounded-[14px] border border-line bg-surface px-[18px] py-4 text-foreground hover:border-brand/40">
            <span className="text-[13px] text-gray-600">{x.label}</span>
            <span className="text-[30px] font-bold leading-tight">{fmt.number(x.value)}</span>
            <span className={`text-xs ${x.warn ? "text-amber-700" : x.good ? "text-green-700" : "text-gray-500"}`}>{x.note}</span>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-start gap-4">
        {ab.can("inbox") && (
          <section className="flex min-w-0 flex-[3_1_420px] flex-col rounded-[14px] border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line px-[18px] py-3.5">
              <h2 className="text-[15px] font-bold">{t("waiting")}</h2>
              <Link href="/inbox?f=unread" className="text-[13px]">{t("allMessages")}</Link>
            </div>
            {d.waiting.length === 0 && <p className="p-6 text-center text-sm text-muted">{t("none")}</p>}
            {d.waiting.map((w) => {
              const mins = w.lastMessageAt ? (now.getTime() - w.lastMessageAt.getTime()) / 60e3 : 0;
              return (
                <Link key={w.id} href={`/inbox/${w.id}`} className="flex items-center gap-3 border-t border-line-soft px-[18px] py-3 text-foreground first:border-t-0 hover:bg-background">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-semibold" style={avatarColors(w.contactPhone)}>{initialOf(w.contactName)}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{w.contactName ?? <bdi dir="ltr">{formatPhone(w.contactPhone)}</bdi>}</span>
                    <span className="truncate text-[13px] text-gray-500">{w.preview ?? ""}</span>
                  </span>
                  <span className={`shrink-0 rounded-lg px-2.5 py-1 text-xs ${mins > 60 ? "bg-amber-100 text-amber-800" : "bg-line-soft text-gray-600"}`}>{t("waits", { t: waitFor(w.lastMessageAt) })}</span>
                </Link>
              );
            })}
          </section>
        )}
        <div className="flex min-w-0 flex-[2_1_300px] flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface px-[18px] py-4">
            <h2 className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-[15px] font-bold">
              {t("numbers")}
              {d.numbers.some(isQr) && <span className="text-xs font-normal text-gray-600">{t("numbersWorking", { n: d.numbers.filter((n) => isQr(n) && syncState(n, now) === "ok").length, all: d.numbers.filter(isQr).length })}</span>}
            </h2>
            {d.numbers.length === 0 && (
              <p className="text-sm text-muted">
                {t("noNumbers")}
                {ab.can("numbers", "write") && <> · <Link href="/settings/numbers">{t("addNumber")}</Link></>}
              </p>
            )}
            {d.numbers.map((n) => {
              const state = isQr(n) ? syncState(n, now) : n.status === "connected" ? "ok" : "down";
              const ok = state === "ok";
              const slow = state === "late";
              return (
                <div key={n.id} className="flex items-center gap-2.5 text-sm">
                  <span className={`h-2.5 w-2.5 rounded-full ${ok ? "bg-green-600" : slow ? "bg-amber-500" : "bg-red-600"}`} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">{n.label}</span>
                    {isQr(n) && n.lastSyncAt && state !== "down" && <span className="text-xs text-gray-500">{t("lastSync", { t: waitFor(n.lastSyncAt) })}</span>}
                  </span>
                  <span className="text-xs text-gray-500">{n.ownerUserId ? name.get(n.ownerUserId) : t("shared")}</span>
                  <span className={`rounded-md px-2 py-0.5 text-xs ${ok ? "bg-green-100 text-green-800" : slow ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-800"}`}>{ok ? t("connected") : slow ? t("lateShort") : t("disconnected")}</span>
                </div>
              );
            })}
          </section>
          {ab.can("assignment") && d.unowned > 0 && (
            <section className="flex flex-col gap-2 rounded-[14px] border border-orange-200 bg-orange-50 px-[18px] py-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-bold text-orange-900">{t("unowned")}</h2>
                <span className="rounded-full bg-orange-600 px-2.5 text-sm font-bold text-white">{fmt.number(d.unowned)}</span>
              </div>
              <p className="text-[13px] text-orange-900/80">{t("unownedHelp")}</p>
              <Link href="/contacts?view=unowned" className="flex items-center gap-1 self-start rounded-lg bg-orange-600 px-3 py-1.5 text-sm font-semibold text-white">
                <Icon name="assign" size={14} />
                {t("assignNow")}
              </Link>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
