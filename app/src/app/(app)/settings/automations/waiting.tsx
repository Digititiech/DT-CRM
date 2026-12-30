import { getTranslations } from "next-intl/server";
import { ConfirmDelete } from "@/components/confirm-delete";
import type { WaitingGroup } from "@/lib/automation/waiting";
import { getDates } from "@/lib/dates-server";
import { cancelWaitingAction } from "./actions";

/** Automatic messages not sent yet, by number and by who wrote them, with a way to cancel them. Shown only while there are any. */
export async function Waiting({ groups, canCancel }: { groups: WaitingGroup[]; canCancel: boolean }) {
  if (!groups.length) return null;
  const t = await getTranslations("automation.waiting");
  const dt = await getDates();
  const total = groups.reduce((n, g) => n + g.count, 0);
  return (
    <section aria-label={t("title", { n: total })} className="flex flex-col gap-3 rounded-[14px] border border-amber-300 bg-amber-50 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="font-bold text-amber-950">{t("title", { n: total })}</h2>
          <p className="text-sm text-amber-900">{t("help")}</p>
        </div>
        {canCancel && groups.length > 1 && <ConfirmDelete action={cancelWaitingAction.bind(null, null, null)} label={t("cancelAll")} title={t("confirmTitle", { n: total })} body={t("confirmBody")} />}
      </div>
      <ul className="divide-y divide-line-soft rounded-[12px] border border-line bg-surface">
        {groups.map((g) => (
          <li key={`${g.numberId}-${g.origin}`} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 basis-60 text-sm">
              <div className="font-semibold">{t("row", { n: g.count, number: g.number })}</div>
              <div className="text-xs text-muted">{t(`from_${g.origin}`)} · {t("span", { first: dt.at(g.first), last: dt.at(g.last) })}</div>
              {g.sample && <p dir="auto" className="mt-1 line-clamp-2 text-xs text-subtle">«{g.sample}»</p>}
            </div>
            {canCancel && <ConfirmDelete action={cancelWaitingAction.bind(null, g.numberId, g.origin)} label={t("cancel")} title={t("confirmTitle", { n: g.count })} body={t("confirmBody")} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
