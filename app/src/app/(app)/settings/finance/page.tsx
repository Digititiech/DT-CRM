import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { withActor } from "@/db/client";
import { getFinanceSettings } from "@/lib/finance/settings";
import { designFor, listAccounts } from "@/lib/finance/service";
import { getCompanySettings } from "@/lib/settings/company";
import { DesignEditor } from "./design-editor";
import { SettingsTabs } from "@/components/settings-tabs";
import { COUNTRY } from "@/lib/settings/country";
import { financeGaps } from "@/lib/finance/readiness";
import { SetupNotice } from "../../finance/_ui/setup-notice";
import { ActionForm } from "@/components/action-form";
import { addAccountAction, financeSettingsAction } from "../../finance/actions";

const field = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";
const box = "flex flex-col gap-4 rounded-[14px] border border-line bg-surface p-5";

/** VAT, numbering, default texts, and the chart of accounts. */
export default async function FinanceSettings() {
  const user = await requireFeature("finance", "write");
  const a = actorOf(user);
  const t = await getTranslations("finance");
  const locale = await getLocale();
  const fin = await withActor(a, (tx) => getFinanceSettings(tx));
  const accounts = await listAccounts(a);
  const cs = await withActor(a, (tx) => getCompanySettings(tx));
  const logo = cs.company.logo;
  const rule = COUNTRY[cs.region.country];
  const gaps = await withActor(a, financeGaps);
  const year = new Date().getFullYear();
  const { design } = await designFor(a);
  return (
    <div className="flex max-w-6xl flex-col gap-5">
      <div>
        <h1 className="text-[22px] font-bold">{t("set_title")}</h1>
        <p className="text-sm text-muted">{t("set_help")}</p>
      </div>
      <SetupNotice gaps={gaps} admin back="/finance" />
      <SettingsTabs
        label={t("set_title")}
        tabs={[
          { id: "design", title: t("ds_title"), sub: t("tab_design_sub"), icon: "palette" },
          { id: "tax", title: t("tab_tax"), sub: t("tab_tax_sub"), icon: "shield", dot: gaps.length ? "warn" : undefined },
          { id: "numbering", title: t("set_numbering"), sub: t("tab_numbering_sub"), icon: "list" },
          { id: "texts", title: t("set_texts"), sub: t("tab_texts_sub"), icon: "note" },
          { id: "discounts", title: t("dc_capTitle"), sub: t("dc_capSub"), icon: "shield" },
          { id: "acceptance", title: t("set_acceptance"), sub: t("tab_acceptance_sub"), icon: "check" },
          { id: "accounts", title: t("set_accounts"), sub: t("tab_accounts_sub"), icon: "finance" },
        ]}
      >
        {{
          design: <DesignEditor initial={design} hasLogo={!!logo} />,
          tax: (
        <ActionForm action={financeSettingsAction} className="flex flex-col gap-4">
          <section className={box}>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-semibold">{t("setup.vat")}</legend>
            {fin.vatStatus === "unset" && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{t("vat_unanswered")}</p>}
            {(["registered", "not_registered"] as const).map((k) => (
              <label key={k} className="flex cursor-pointer items-start gap-3 rounded-[10px] border border-line p-3 text-sm has-checked:border-brand has-checked:bg-brand-soft">
                <input type="radio" name="vatStatus" value={k} defaultChecked={fin.vatStatus === k} className="mt-0.5 h-4 w-4 accent-brand" />
                <span>
                  <span className="block font-semibold">{t(`setup.${k}`)}</span>
                  <span className="text-muted">{t(`setup.${k}_help`)}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm">
              {t("set_trn")}
              <input name="trn" defaultValue={fin.trn} dir="ltr" className={field} />
              {rule.trn && <span className="text-xs text-subtle">{locale === "en" ? rule.trnEn : rule.trnAr}</span>}
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              {t("set_rate")}
              <input name="defaultTaxRate" type="number" min={0} max={100} step="0.01" defaultValue={fin.defaultTaxRate} dir="ltr" className={field} />
            </label>
          </div>
          <p className="text-xs text-subtle">{t("set_seller")}</p>
        </section>
          <div className="flex justify-end">
            <button className="h-10 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink">{t("set_save")}</button>
          </div>
        </ActionForm>
          ),
          numbering: (
        <ActionForm action={financeSettingsAction} className="flex flex-col gap-4">
          <section className={box}>
          <h2 className="font-semibold">{t("set_numbering")}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {(["quotePrefix", "invoicePrefix", "creditPrefix", "deliveryPrefix", "receiptPrefix"] as const).map((k) => (
              <label key={k} className="flex flex-col gap-1.5 text-sm">
                {t(({ quotePrefix: "set_qp", invoicePrefix: "set_ip", creditPrefix: "set_cp", deliveryPrefix: "set_dp", receiptPrefix: "set_rp" } as const)[k])}
                <input name={k} defaultValue={fin[k]} required maxLength={8} pattern="[A-Za-z0-9\-]+" dir="ltr" className={field} />
              </label>
            ))}
          </div>
          <p className="text-xs text-subtle">{t("set_numHint", { ex: `${fin.invoicePrefix}-${year}-0001` })}</p>
          <h2 className="font-semibold">{t("set_terms")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm">
              {t("set_payDays")}
              <input name="paymentTermsDays" type="number" min={0} max={365} defaultValue={fin.paymentTermsDays} dir="ltr" className={field} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm">
              {t("set_validDays")}
              <input name="quoteValidDays" type="number" min={1} max={365} defaultValue={fin.quoteValidDays} dir="ltr" className={field} />
            </label>
          </div>
        </section>
          <div className="flex justify-end">
            <button className="h-10 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink">{t("set_save")}</button>
          </div>
        </ActionForm>
          ),
          texts: (
        <ActionForm action={financeSettingsAction} className="flex flex-col gap-4">
          <section className={box}>
          <h2 className="font-semibold">{t("set_texts")}</h2>
          <label className="flex flex-col gap-1.5 text-sm">
            {t("set_notes")}
            <textarea name="notes" rows={2} defaultValue={fin.notes} className="rounded-[10px] border border-line px-3 py-2 outline-none focus:border-brand" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            {t("set_termsText")}
            <textarea name="terms" rows={4} defaultValue={fin.terms} className="rounded-[10px] border border-line px-3 py-2 outline-none focus:border-brand" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            {t("set_deliveryTerms")}
            <textarea name="deliveryTerms" rows={2} defaultValue={fin.deliveryTerms} className="rounded-[10px] border border-line px-3 py-2 outline-none focus:border-brand" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            {t("set_receiptNote")}
            <textarea name="receiptNote" rows={2} defaultValue={fin.receiptNote} className="rounded-[10px] border border-line px-3 py-2 outline-none focus:border-brand" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            {t("set_waText")}
            <textarea name="whatsappText" rows={2} defaultValue={fin.whatsappText} className="rounded-[10px] border border-line px-3 py-2 outline-none focus:border-brand" />
            <span className="text-xs text-subtle">{t("set_waTextHint")}</span>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            {t("set_reminder")}
            <textarea name="reminderText" rows={3} defaultValue={fin.reminderText} className="rounded-[10px] border border-line px-3 py-2 outline-none focus:border-brand" />
            <span className="text-xs text-subtle">{t("set_reminderHint")}</span>
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            {t("set_bank")}
            <textarea name="bankDetails" rows={3} defaultValue={fin.bankDetails} dir="auto" className="rounded-[10px] border border-line px-3 py-2 outline-none focus:border-brand" />
          </label>
        </section>
          <div className="flex justify-end">
            <button className="h-10 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink">{t("set_save")}</button>
          </div>
        </ActionForm>
          ),
          discounts: (
        <ActionForm action={financeSettingsAction} className="flex flex-col gap-4">
          <section className={box}>
            <h2 className="font-semibold">{t("dc_capTitle")}</h2>
            <p className="text-sm text-muted">{t("dc_capHelp")}</p>
            <label className="flex max-w-xs flex-col gap-1.5 text-sm">
              {t("dc_capField")}
              <input name="discountCap" type="number" min={0} max={100} step="0.01" dir="ltr" defaultValue={fin.discountCap ?? ""} className={field} />
              <span className="text-xs text-subtle">{t("dc_capEmpty")}</span>
            </label>
          </section>
          <div className="flex justify-end">
            <button className="h-10 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink">{t("set_save")}</button>
          </div>
        </ActionForm>
          ),
          acceptance: (
        <ActionForm action={financeSettingsAction} className="flex flex-col gap-4">
          <section className={box}>
          <h2 className="font-semibold">{t("set_acceptance")}</h2>
          <p className="text-sm text-muted">{t("set_acceptanceHelp")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["quoteAcceptance", "deliveryConfirm"] as const).map((k) => (
              <label key={k} className="flex flex-col gap-1.5 text-sm">
                {t(k === "quoteAcceptance" ? "set_quoteAccept" : "set_deliveryConfirm")}
                <select name={k} defaultValue={fin[k]} className={field}>
                  <option value="any">{t("acc_any")}</option>
                  <option value="signature">{t("acc_signature")}</option>
                  <option value="link">{t("acc_link")}</option>
                </select>
              </label>
            ))}
          </div>
        </section>
          <div className="flex justify-end">
            <button className="h-10 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink">{t("set_save")}</button>
          </div>
        </ActionForm>
          ),
          accounts: (
            <>
      <section className={box}>
        <div>
          <h2 className="font-semibold">{t("set_accounts")}</h2>
          <p className="text-sm text-muted">{t("set_accHelp")}</p>
        </div>
        <ul className="divide-y divide-line-soft text-sm">
          {accounts.map((x) => (
            <li key={x.id} className="flex items-center gap-3 py-2">
              <span dir="ltr" className="w-12 tabular-nums text-subtle">{x.code}</span>
              <span className="flex-1">{locale === "ar" ? x.nameAr : x.nameEn}</span>
              <span className="text-xs text-muted">{t(`t_${x.type}`)}</span>
            </li>
          ))}
        </ul>
        <ActionForm action={addAccountAction} resetOnSuccess className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-48 flex-1 flex-col gap-1.5 text-sm">
            {t("set_accName")}
            <input name="name" required className={field} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            {t("set_accType")}
            <select name="type" className={field}>
              <option value="expense">{t("acc_expense")}</option>
              <option value="bank">{t("acc_bank")}</option>
              <option value="cash">{t("acc_cash")}</option>
            </select>
          </label>
          <button className="h-10 rounded-[10px] border border-brand px-4 text-sm font-semibold text-brand">{t("set_addAcc")}</button>
        </ActionForm>
      </section>
            </>
          ),
        }}
      </SettingsTabs>
    </div>
  );
}
