import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature, abilities } from "@/lib/guard";
import { listItems } from "@/lib/finance/service";
import { getFinanceSettings } from "@/lib/finance/settings";
import { getCompanySettings } from "@/lib/settings/company";
import { withActor } from "@/db/client";
import { ActionForm } from "@/components/action-form";
import { itemAction } from "../actions";
import { Money } from "../_ui/bits";

const field = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";

/** Products and services to pick on quotes and invoices. */
export default async function Items() {
  const user = await requireFeature("finance");
  const a = actorOf(user);
  const canWrite = abilities(user).can("finance", "write");
  const t = await getTranslations("finance");
  const locale = await getLocale();
  const items = await listItems(a, true);
  const { fin, cur } = await withActor(a, async (tx) => ({ fin: await getFinanceSettings(tx), cur: (await getCompanySettings(tx)).region.currency }));
  const row = (it?: (typeof items)[number]) => (
    <>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        {t("it_name")}
        <input name="name" required defaultValue={it?.name} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        {t("it_desc")}
        <input name="description" defaultValue={it?.description ?? ""} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("it_unit")}
        <input name="unit" defaultValue={it?.unit ?? ""} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("it_price")}
        <input name="price" required inputMode="decimal" dir="ltr" defaultValue={it ? String(Number(it.price)) : ""} className={field} />
      </label>
      {fin.vatRegistered ? (
        <label className="flex flex-col gap-1 text-sm">
          {t("it_tax")}
          <input name="taxRate" inputMode="decimal" dir="ltr" defaultValue={it ? String(Number(it.taxRate)) : String(fin.defaultTaxRate)} className={field} />
        </label>
      ) : (
        <input type="hidden" name="taxRate" value={it ? String(Number(it.taxRate)) : String(fin.defaultTaxRate)} />
      )}
    </>
  );
  return (
    <div className="flex flex-col gap-4">
      {canWrite && (
        <ActionForm action={itemAction.bind(null, null)} resetOnSuccess className="grid items-end gap-3 rounded-[14px] border border-line bg-surface p-4 sm:grid-cols-4 lg:grid-cols-8">
          <h2 className="font-semibold sm:col-span-4 lg:col-span-8">{t("it_add")}</h2>
          {row()}
          <button className="h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">{t("it_save")}</button>
        </ActionForm>
      )}
      {items.length === 0 ? (
        <p className="rounded-[14px] border border-dashed border-line p-8 text-center text-sm text-muted">{t("it_none")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((it) => (
            <li key={it.id} className="rounded-[14px] border border-line bg-surface">
              <details>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3">
                  <span className="font-medium">{it.name}</span>
                  {it.description && <span className="text-sm text-muted">{it.description}</span>}
                  {!it.active && <span className="rounded bg-line-soft px-1.5 py-0.5 text-[11px] text-muted">{t("it_hidden")}</span>}
                  <span className="flex-1" />
                  <Money v={it.price} cur={cur} locale={locale} className="font-semibold" />
                  {it.unit && <span className="text-xs text-subtle">/ {it.unit}</span>}
                </summary>
                {canWrite && (
                  <ActionForm action={itemAction.bind(null, it.id)} className="grid items-end gap-3 border-t border-line-soft p-4 sm:grid-cols-4 lg:grid-cols-8">
                    {row(it)}
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="active" defaultChecked={it.active} />
                      {t("it_active")}
                    </label>
                    <button className="h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">{t("it_save")}</button>
                  </ActionForm>
                )}
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
