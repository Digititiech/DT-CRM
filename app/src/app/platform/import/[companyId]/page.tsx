import { notFound, redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { listCompanies } from "@/lib/platform/companies";
import { IMPORT_STEPS, listImports } from "@/lib/platform/imports";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { startImportAction } from "../../actions";
import { Suspense } from "react";
import { estimatedBytes, ghlDocumentInventory } from "@/lib/platform/ghl-documents";
import { Refresher } from "./refresher";

export const dynamic = "force-dynamic";

/** Import a company's GoHighLevel data on the server, with live progress. Platform admin only. */
export default async function ImportPage({ params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const u = await getSessionUser();
  if (!u) redirect("/login");
  if (u.platformRole !== "admin") redirect("/");
  const by = { id: u.id, platformRole: u.platformRole };
  const company = (await listCompanies(by)).find((c) => c.id === companyId);
  if (!company) notFound();
  const t = await getTranslations("import");
  const fmt = await getFormatter();
  const jobs = await listImports(by, companyId);
  const active = jobs.some((j) => j.status === "queued" || j.status === "running");
  const badge: Record<string, string> = {
    queued: "bg-gray-100 text-gray-700",
    running: "bg-blue-100 text-blue-800",
    done: "bg-green-100 text-green-800",
    failed: "bg-red-100 text-red-800",
  };
  return (
    <div>
      <Refresher active={active} />
      <main className="mx-auto grid max-w-6xl gap-6 p-6 lg:grid-cols-[1fr_2fr]">
        <section className="h-fit space-y-3 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">{t("start")}</h2>
          <p className="text-sm text-muted">{t("help")}</p>
          {active && <p className="rounded-md bg-blue-50 p-3 text-sm text-blue-800">{t("busy")}</p>}
            <ActionForm action={startImportAction.bind(null, companyId)} resetOnSuccess className="grid gap-3">
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t("locationId")}</span>
                <input name="locationId" required dir="ltr" autoComplete="off" className={inputCls} />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t("locationName")}</span>
                <input name="locationName" maxLength={120} autoComplete="off" className={inputCls} />
                <span className="text-xs text-subtle">{t("locationNameHelp")}</span>
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t("token")}</span>
                <input name="token" type="password" required dir="ltr" autoComplete="off" className={inputCls} />
                <span className="text-xs text-subtle">{t("tokenHelp")}</span>
              </label>
              <fieldset className="grid gap-1.5 text-sm">
                <legend className="mb-1 font-medium">{t("steps")}</legend>
                {IMPORT_STEPS.map((s) => (
                  <label key={s} className="flex items-center gap-2">
                    <input type="checkbox" name="steps" value={s} defaultChecked={s !== "documents"} />
                    {t(`step.${s}`)}
                  </label>
                ))}
                <span className="text-xs text-subtle">{t("stepsHelp")}</span>
              </fieldset>
              <label className="grid gap-1 text-sm">
                <span className="font-medium">{t("since")}</span>
                <input name="since" type="date" dir="ltr" className={inputCls} />
                <span className="text-xs text-subtle">{t("sinceHelp")}</span>
              </label>
              <button className={btnCls}>{t("run")}</button>
            </ActionForm>
        </section>
        <section className="space-y-3">
          {jobs.length > 0 && !active && (
            <Suspense fallback={<p className="rounded-lg border border-line bg-surface p-4 text-sm text-muted">{t("docs.counting")}</p>}>
              <Documents companyId={companyId} />
            </Suspense>
          )}
          <h2 className="font-semibold">{t("history")}</h2>
          {jobs.length === 0 && <p className="text-sm text-muted">{t("none")}</p>}
          {jobs.map((j) => (
            <article key={j.id} className="space-y-2 rounded-lg border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={`rounded px-2 py-0.5 text-xs font-semibold ${badge[j.status]}`}>{t(`status.${j.status}`)}</span>
                <b>{j.locationName ?? j.locationId}</b>
                <span className="text-muted">{(j.steps as string[]).map((s) => t(`step.${s}`)).join(" · ")}</span>
                <span className="ms-auto text-xs text-subtle">{fmt.dateTime(j.createdAt, { dateStyle: "medium", timeStyle: "short" })}</span>
              </div>
              {j.error && <p className="rounded bg-red-50 p-2 text-sm text-red-800" dir="ltr">{j.error}</p>}
              {j.report != null && (
                <pre dir="ltr" className="overflow-x-auto rounded bg-gray-50 p-2 text-xs">{JSON.stringify(j.report, null, 2)}</pre>
              )}
              {j.log && (
                <pre dir="ltr" className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded bg-gray-900 p-2 text-xs text-gray-100">{j.log.split("\n").slice(-60).join("\n")}</pre>
              )}
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}

/** Documents this company still has only as links into GoHighLevel. */
async function Documents({ companyId }: { companyId: string }) {
  const t = await getTranslations("import.docs");
  const fmt = await getFormatter();
  const d = await ghlDocumentInventory(companyId);
  const mb = estimatedBytes(d) / 1048576;
  return (
    <div className="space-y-2 rounded-lg border border-line bg-surface p-4">
      <h2 className="font-semibold">{t("title")}</h2>
      {d.files === 0 ? (
        <p className="text-sm text-muted">{t("none")}</p>
      ) : (
        <>
          <p className="text-sm">{t("summary", { files: d.files, size: mb >= 1024 ? `${fmt.number(mb / 1024, { maximumFractionDigits: 1 })} GB` : `${fmt.number(Math.max(1, Math.round(mb)))} MB` })}</p>
          <p className={`text-sm ${d.sample.opened < d.sample.tried ? "text-amber-800" : "text-muted"}`}>{t("sample", { opened: d.sample.opened, tried: d.sample.tried })}</p>
          <ul className="divide-y divide-line-soft text-sm">
            {d.fields.map((f) => (
              <li key={f.of + f.name} className="flex justify-between gap-3 py-1.5">
                <span><bdi>{f.name}</bdi> <span className="text-muted">· {t(f.of)}</span></span>
                <span className="tabular-nums">{fmt.number(f.files)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
