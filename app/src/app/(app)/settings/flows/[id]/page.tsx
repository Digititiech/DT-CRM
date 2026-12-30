import { QR_TYPES } from "@/lib/channels";
import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, ne, inArray } from "drizzle-orm";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { ConfirmDelete } from "@/components/confirm-delete";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { actorOf } from "@/lib/auth";
import { contactFieldDefs } from "@/lib/contacts/fields-admin";
import { abilities, requireSettings } from "@/lib/guard";
import { companyHas } from "@/lib/permissions/features";
import { cleanDef } from "@/lib/flows/define";
import { flowChoices, flowVersions, getFlow, listRuns } from "@/lib/flows/service";
import { listTypes, userNames } from "@/lib/work/service";
import { deleteFlowAction } from "../actions";
import { FlowToggle } from "../list-controls";
import { FlowBuilder } from "./builder";
import type { BuilderData } from "./parts";
import { CancelAll, RestoreButton, RunNow } from "./run-controls";

const TONE: Record<string, string> = { done: "bg-emerald-100 text-emerald-800", failed: "bg-red-100 text-red-800", waiting: "bg-amber-100 text-amber-900", queued: "bg-amber-100 text-amber-900" };

/** One flow: build it, see what it did, go back to an earlier version. */
export default async function FlowPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; status?: string }> }) {
  const [{ id }, sp] = [await params, await searchParams];
  const user = await requireSettings("flows");
  const actor = actorOf(user);
  const ab = abilities(user);
  const r = await getFlow(actor, id).catch(() => null);
  if (!r) notFound();
  const [t, fmt, locale] = [await getTranslations("flows"), await getFormatter(), await getLocale()];
  const dt = await getDates();
  const write = ab.can("flows", "write");
  const publish = write && ab.extra("flows", "publish");
  const seeRuns = ab.extra("flows", "runs");
  const tab = sp.tab === "runs" && seeRuns ? "runs" : sp.tab === "versions" ? "versions" : "build";
  const f = r.flow;
  const L = (ar: string, en: string) => (locale === "en" ? en || ar : ar || en);

  let body: React.ReactNode;
  if (tab === "build") {
    const [types, people, choices, more] = await Promise.all([
      listTypes(actor),
      userNames(actor),
      flowChoices(actor),
      withActor(actor, async (tx) => ({
        templates: await tx.select({ id: s.messageTemplate.id, name: s.messageTemplate.name }).from(s.messageTemplate).orderBy(asc(s.messageTemplate.name)),
        forms: await tx.select({ id: s.form.id, name: s.form.name }).from(s.form).orderBy(asc(s.form.name)),
        tags: (await tx.select({ name: s.tag.name }).from(s.tag).orderBy(asc(s.tag.name))).map((x) => x.name),
        numbers: await tx.select({ id: s.whatsappNumber.id, name: s.whatsappNumber.label }).from(s.whatsappNumber).where(and(ne(s.whatsappNumber.status, "archive"), inArray(s.whatsappNumber.type, [...QR_TYPES]))).orderBy(asc(s.whatsappNumber.label)),
        fields: await contactFieldDefs(tx),
      })),
    ]);
    const data: BuilderData = {
      types: types.map((x) => ({ key: x.key, name: L(x.nameAr, x.nameEn), stages: x.stages.map((st) => ({ key: st.key, name: L(st.nameAr, st.nameEn) })), fields: (x.fields ?? []).map((d) => ({ key: d.key, name: L(d.labelAr, d.labelEn), type: d.type })) })),
      people: people.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name })),
      templates: more.templates,
      forms: more.forms,
      tags: more.tags,
      numbers: more.numbers,
      fields: more.fields.map((d) => ({ key: d.key, name: L(d.labelAr, d.labelEn), type: d.type })),
      lists: choices.lists,
      items: choices.items,
      accounts: choices.accounts.map((a) => ({ id: a.id, name: L(a.nameAr, a.nameEn), kind: a.kind ?? "" })),
      off: ["finance", "work", "tasks", "templates", "notes", "inbox", "forms", "flows_time", "flows_branches", "flows_finance"].filter((k) => !companyHas(user.companyFeatures, k)),
    };
    body = <FlowBuilder id={id} name={f.name} def={cleanDef(f.draft)} issues={r.issues} data={data} canWrite={write} canPublish={publish} version={r.published?.version ?? null} changed={r.changed} />;
  } else if (tab === "runs") {
    const rows = await listRuns(actor, { flowId: id, status: sp.status, limit: 50 });
    const canRun = write && ab.extra("flows", "run");
    body = (
      <div className="flex flex-col gap-4">
        {canRun && <RunNow id={id} ready={f.active} />}
        {canRun && r.going > 0 && <CancelAll id={id} n={r.going} />}
        {rows.length === 0 ? (
          <p className="rounded-[14px] border border-dashed border-line p-6 text-center text-sm text-muted">{t("noRuns")}</p>
        ) : (
          <ul className="divide-y divide-line-soft rounded-[14px] border border-line bg-surface">
            {rows.map((x) => (
              <li key={x.id}>
                <Link href={`/settings/flows/runs/${x.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-brand-soft">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-semibold">{x.contactName || (x.contactPhone ? `+${x.contactPhone}` : t("noCustomer"))}</span>
                    <span className="text-xs text-subtle">{dt.at(x.createdAt)} · {t(`by_${x.startedBy}` as "by_event")} · {t("version", { n: x.version })}</span>
                    {x.status === "waiting" && <span className="text-xs text-subtle">{t("resumes", { when: dt.at(x.wakeAt) })}</span>}
                  </span>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${TONE[x.status] ?? "bg-line-soft text-muted"}`}>{t(`st_${x.status}` as "st_done")}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-subtle">{t("keep")}</p>
      </div>
    );
  } else {
    const vs = await flowVersions(actor, id);
    body = vs.length ? (
      <ul className="divide-y divide-line-soft rounded-[14px] border border-line bg-surface">
        {vs.map((v) => (
          <li key={v.id} className="flex items-center gap-3 px-4 py-3">
            <span className="flex flex-1 flex-col">
              <span className="font-semibold">{t("version", { n: v.version })}{v.id === f.versionId && <span className="ms-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">{t("live")}</span>}</span>
              <span className="text-xs text-subtle">{t("publishedAt", { when: dt.at(v.publishedAt) })}{v.by ? ` · ${v.by}` : ""}</span>
            </span>
            {write && <RestoreButton id={id} version={v.version} />}
          </li>
        ))}
      </ul>
    ) : (
      <p className="rounded-[14px] border border-dashed border-line p-6 text-center text-sm text-muted">{t("noVersions")}</p>
    );
  }

  return (
    <div className="flex min-w-0 max-w-3xl flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link href="/settings/flows" className="text-sm text-brand underline">{t("allFlows")}</Link>
        <span className="flex-1" />
        {publish && <ConfirmDelete action={deleteFlowAction.bind(null, id)} title={t("deleteTitle", { name: f.name })} body={t("deleteBody")} variant="icon" redirectTo="/settings/flows" />}
        {f.versionId && <span className="flex items-center gap-2 text-sm"><span>{f.active ? t("on") : t("off")}</span><FlowToggle id={id} on={f.active} disabled={!publish} name={f.name} /></span>}
      </div>
      {f.pausedReason === "loop" && <p role="alert" className="rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-900">{t("loop")}</p>}
      <nav className="flex gap-1 border-b border-line" aria-label={t("title")}>
        {(["build", ...(seeRuns ? ["runs"] : []), "versions"] as ("build" | "runs" | "versions")[]).map((k) => (
          <Link key={k} href={k === "build" ? `/settings/flows/${id}` : `/settings/flows/${id}?tab=${k}`} aria-current={tab === k ? "page" : undefined} className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold ${tab === k ? "border-brand text-brand" : "border-transparent text-muted"}`}>{t(k)}</Link>
        ))}
      </nav>
      {body}
    </div>
  );
}
