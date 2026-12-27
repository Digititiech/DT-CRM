import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, eq, ne } from "drizzle-orm";
import { getTranslations, getFormatter } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature, abilities } from "@/lib/guard";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { listCampaigns } from "@/lib/campaigns/service";
import { getCompanySettings } from "@/lib/settings/company";
import { campaignStatusAction } from "./actions";

const BADGE: Record<string, string> = { running: "bg-emerald-100 text-emerald-800", paused: "bg-amber-100 text-amber-800", done: "bg-line-soft text-gray-700", cancelled: "bg-red-50 text-red-800", draft: "bg-line-soft text-gray-700" };

/** Promotion campaigns: list, progress, pause/resume/cancel, and a new campaign. */
export default async function Campaigns({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  if ((await searchParams).new) redirect("/campaigns/new");
  const user = await requireFeature("campaigns");
  const a = actorOf(user);
  const t = await getTranslations("campaigns");
  const fmt = await getFormatter();
  const canWrite = abilities(user).can("campaigns", "write") && user.role !== "agent";
  const [rows, data] = await Promise.all([
    user.role === "agent" ? [] : listCampaigns(a),
    withActor(a, async (tx) => ({
      templates: await tx.select({ id: s.messageTemplate.id, name: s.messageTemplate.name }).from(s.messageTemplate).orderBy(asc(s.messageTemplate.name)),
      numbers: await tx.select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label, status: s.whatsappNumber.status }).from(s.whatsappNumber).where(and(ne(s.whatsappNumber.status, "archive"), ne(s.whatsappNumber.type, "email"))),
      tags: (await tx.select({ name: s.tag.name }).from(s.tag).orderBy(asc(s.tag.name))).map((x) => x.name),
      people: await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).where(eq(s.user.active, true)).orderBy(asc(s.user.name)),
      limits: (await getCompanySettings(tx)).campaigns,
    })),
  ]);
  return (
    <div className="flex max-w-5xl flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <p className="text-sm text-muted">{t("help", { n: data.limits.batchSize, a: data.limits.intervalMin, b: data.limits.intervalMax, cap: data.limits.dailyCap })}</p>
        </div>
        {canWrite && <Link href="/campaigns/new" className="flex h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">+ {t("new")}</Link>}
      </div>
      {data.numbers.length === 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t("noNumber")} <Link href="/settings/numbers" className="underline">{t("addNumber")}</Link></p>}
      {rows.length === 0 && <p className="rounded-[14px] border border-dashed border-line p-8 text-center text-sm text-muted">{t("none")}</p>}
      <ul className="flex flex-col gap-3">
        {rows.map(({ c, template, number }) => {
          const pct = c.total ? Math.round(((c.sent + c.skipped) / c.total) * 100) : 0;
          return (
            <li key={c.id} className="rounded-[14px] border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-semibold">{c.name}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs ${BADGE[c.status] ?? ""}`}>{t(`status_${c.status}`)}</span>
                <span className="flex-1" />
                {canWrite && c.status === "running" && <form action={campaignStatusAction.bind(null, c.id, "paused")}><button className="h-8 rounded-lg border border-line px-3 text-sm hover:bg-background">{t("disable")}</button></form>}
                {canWrite && c.status === "draft" && <Link href={`/campaigns/${c.id}/edit`} className="flex h-8 items-center rounded-lg bg-brand px-3 text-sm font-semibold text-brand-ink">{t("openPreview")}</Link>}
                {canWrite && c.status === "paused" && <form action={campaignStatusAction.bind(null, c.id, "running")}><button className="h-8 rounded-lg border border-brand px-3 text-sm font-semibold text-brand hover:bg-brand-soft">{t("enable")}</button></form>}
                {canWrite && ["running", "paused", "draft"].includes(c.status) && <form action={campaignStatusAction.bind(null, c.id, "cancelled")}><button className="text-sm text-danger underline">{t("cancel")}</button></form>}
              </div>
              {(c.bodyAr || c.attachmentName) && (
                <p className="mt-1.5 line-clamp-2 text-sm text-gray-700" dir="auto">
                  {c.attachmentMime && <span className="me-1.5 rounded bg-line-soft px-1.5 py-0.5 text-[11px] text-muted">{t(`builder.kind_${c.attachmentMime.startsWith("image/") ? "image" : c.attachmentMime.startsWith("video/") ? "video" : "document"}`)}</span>}
                  {c.bodyAr}
                </p>
              )}
              <div className="mt-1 text-xs text-subtle">{c.attachmentName && <span className="me-1.5 rounded bg-sky-50 px-1.5 py-0.5 text-sky-800">📎 {c.attachmentName}</span>}{c.schedule?.mode && <span className="me-1.5">{t(`builder.mode_${c.schedule.mode}`)}{c.endAt ? ` · ${t("until", { at: fmt.dateTime(c.endAt, { dateStyle: "short", timeStyle: "short" }) })}` : ""} ·</span>}{t("meta", { template: template ?? t("ownMessage"), number: c.sendFrom === "owner" ? t("ownerNumbers", { number: number ?? "—" }) : number ?? "—", date: fmt.dateTime(c.createdAt, { dateStyle: "medium", timeStyle: "short" }) })}</div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-line-soft" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("progress")}>
                <div className="h-full bg-brand" style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-4 text-xs text-gray-600">
                <span>{t("sent", { n: c.sent, total: c.total })}</span>
                {c.skipped > 0 && <span>{t("skipped", { n: c.skipped })}</span>}
                {c.status === "running" && c.nextBatchAt && <span>{t("next", { at: fmt.dateTime(c.nextBatchAt, { timeStyle: "short", dateStyle: "short" }) })}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
