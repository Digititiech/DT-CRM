import { getDates } from "@/lib/dates-server";
import { getFormatter, getTranslations } from "next-intl/server";
import { getPlatformConfig } from "@/lib/platform/config";
import { requirePlatform } from "@/lib/guard";
import { archivedCompanies } from "@/lib/delete/service";
import { ActionForm } from "@/components/action-form";
import { restoreCompanyAction } from "../actions";

/** Archived companies, waiting 48 hours before they are deleted for good. */
export default async function Bin() {
  const u = await requirePlatform("companies.edit");
  const t = await getTranslations("platform.bin");
  const fmt = await getFormatter();
  const dt = await getDates();
  const list = await archivedCompanies();
  return (
    <div className="flex max-w-4xl flex-col gap-4 px-4 py-6 md:px-8">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help", { h: (await getPlatformConfig()).retention.companyPurgeHours })}</p>
      </div>
      {list.length === 0 && <p className="rounded-[14px] border border-dashed border-line p-8 text-center text-sm text-muted">{t("empty")}</p>}
      <ul className="flex flex-col gap-2">
        {list.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-surface px-4 py-3">
            <div className="flex-1">
              <div className="font-semibold">{c.name}</div>
              <div className="text-sm text-muted">
                {t("archivedAt", { date: dt.at(c.archivedAt!) })} · {c.purgeAt && t("purgeIn", { when: fmt.relativeTime(c.purgeAt) })}
              </div>
            </div>
            {u.platformRole === "admin" && (
              <ActionForm action={restoreCompanyAction.bind(null, c.id)}>
                <button className="h-9 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">{t("restore")}</button>
              </ActionForm>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
