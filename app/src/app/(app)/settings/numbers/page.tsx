import { SYNC_LATE_MINUTES, syncState } from "@/lib/inbox/sync";
import { isNumber } from "@/lib/inbox/number-summary";
import { getDates } from "@/lib/dates-server";
import { requireSettings } from "@/lib/guard";
import { eq, ne, inArray } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { createNumberAction, syncHistoryAction, updateNumberAction } from "../actions";
import { LinkPanel } from "./link-panel";
import { deleteNumberConfirmed } from "../../delete-actions";
import { ConfirmDelete } from "@/components/confirm-delete";

export default async function Numbers() {
  const u = (await requireSettings("numbers"));
  const t = await getTranslations("settings");
  const dt = await getDates();
  const { numbers, users, handlers } = await withActor(actorOf(u), async (tx) => ({
    numbers: await tx.select().from(s.whatsappNumber).where(isNumber).orderBy(s.whatsappNumber.createdAt),
    users: await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).where(eq(s.user.active, true)).orderBy(s.user.name),
    handlers: await tx.select().from(s.numberHandler),
  }));
  const types = ["sales", "customer_service", "promotion"] as const;

  const fields = (n?: (typeof numbers)[number]) => {
    const hs = new Set(handlers.filter((h) => h.numberId === n?.id).map((h) => h.userId));
    return (
      <>
        <input name="label" required defaultValue={n?.label} placeholder={t("label")} className={inputCls} />
        <select name="type" defaultValue={n?.type ?? "sales"} className={inputCls}>
          {types.map((k) => (
            <option key={k} value={k}>{t(`types.${k}`)}</option>
          ))}
        </select>
        <select name="owner" defaultValue={n?.ownerUserId ?? ""} className={inputCls}>
          <option value="">{t("owner")}: {t("none")}</option>
          {users.map((x) => (
            <option key={x.id} value={x.id}>{t("owner")}: {x.name}</option>
          ))}
        </select>
        <fieldset className="space-y-1">
          <legend className="text-sm text-muted">{t("handlers")}</legend>
          <div className="flex flex-wrap gap-3">
            {users.map((x) => (
              <label key={x.id} className="flex items-center gap-1 text-sm">
                <input type="checkbox" name="handlers" value={x.id} defaultChecked={hs.has(x.id)} /> {x.name}
              </label>
            ))}
          </div>
        </fieldset>
      </>
    );
  };

  const liveCount = numbers.length;
  const working = numbers.filter((n) => syncState(n) === "ok").length;
  return (
    <div className="space-y-8">
      {liveCount === 0 && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{t("noLiveNumbers")}</p>}
      {liveCount > 0 && <p className={`text-sm font-semibold ${working < liveCount ? "text-amber-800" : "text-emerald-800"}`}>{t("numbersWorking", { n: working, all: liveCount })}</p>}
      <ul className="space-y-4">
        {numbers.filter((n) => n.status !== "archive").map((n) => (
          <li key={n.id} className="rounded-lg border border-line bg-surface p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-semibold">{n.label}</div>
                <div className="text-sm text-muted">
                  {n.phone ? <bdi dir="ltr">+{n.phone}</bdi> : <span>{t("phoneAfterLink")}</span>} · {t(`types.${n.type}`)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {n.status === "archive" ? (
                  <span className="rounded-full bg-line-soft px-3 py-1 text-sm text-muted">{t("statuses.archive")}</span>
                ) : (
                  <span className={`rounded-full px-3 py-1 text-sm ${syncState(n) === "ok" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                    {syncState(n) === "late" ? t("syncLateShort") : t(`statuses.${(["connected", "connecting", "disconnected", "logged_out"].includes(n.status) ? n.status : "disconnected") as "connected"}`)}
                  </span>
                )}
                {n.status !== "archive" && <ConfirmDelete
                  variant="icon"
                  action={deleteNumberConfirmed.bind(null, n.id)}
                  title={t("deleteTitle", { name: n.label })}
                  body={liveCount === 1 ? t("deleteLastBody") : t("deleteBody")}
                />}
              </div>
            </div>
            <LinkPanel numberId={n.id} status={n.status} refused={n.linkRefused} />
            {n.status === "connected" && (
              <p role={syncState(n) === "late" ? "alert" : undefined} className={`mt-3 rounded-lg px-3 py-2 text-sm ${syncState(n) === "late" ? "bg-amber-50 text-amber-950" : "bg-background text-gray-700"}`}>
                {n.lastSyncAt ? t("lastSync", { at: dt.at(n.lastSyncAt) }) : t("neverSync")} {syncState(n) === "late" ? t("syncLate", { n: SYNC_LATE_MINUTES }) : t("syncOk")}
              </p>
            )}
            {n.status === "connected" && (
              <form action={syncHistoryAction.bind(null, n.id)} className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted">
                <span>
                  {n.historyRequestedAt && (!n.historySyncedAt || n.historyRequestedAt > n.historySyncedAt)
                    ? t("historyPending")
                    : n.historySyncedAt
                      ? t("historyDone", { at: dt.at(n.historySyncedAt) })
                      : t("historyFirst")}
                </span>
                <button className="rounded-lg border border-line bg-surface px-3 py-1.5 font-semibold text-ink">{t("historySync")}</button>
              </form>
            )}
            <details className="mt-3">
              <summary className="cursor-pointer text-sm text-brand">{t("edit")}</summary>
              <ActionForm action={updateNumberAction.bind(null, n.id)} className="mt-3 grid max-w-xl gap-2">
                {fields(n)}
                <button className={btnCls}>{t("save")}</button>
              </ActionForm>
            </details>
          </li>
        ))}
      </ul>

      <section className="max-w-xl rounded-lg border border-line bg-surface p-4">
        <h2 className="mb-3 font-semibold">{t("addNumber")}</h2>
        <ActionForm action={createNumberAction} resetOnSuccess className="grid gap-2">
          <p className="text-sm text-muted">{t("phoneAuto")}</p>
          {fields()}
          <button className={btnCls}>{t("addNumber")}</button>
        </ActionForm>
      </section>
    </div>
  );
}
