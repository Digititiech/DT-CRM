import { getDates } from "@/lib/dates-server";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { actorOf } from "@/lib/auth";
import { requireFeature, abilities } from "@/lib/guard";
import Link from "next/link";
import { invoiceChoices, listAccounts, listExpenses, listSuppliers } from "@/lib/finance/service";
import { toMinor } from "@/lib/finance/money";
import { getFinanceSettings } from "@/lib/finance/settings";
import { getCompanySettings } from "@/lib/settings/company";
import { withActor } from "@/db/client";
import { Money } from "../_ui/bits";
import { PeriodBar, periodOf } from "../_ui/period";
import { ExpenseForm, VoidExpense } from "./expense-form";

/** Expenses: record one (with receipt), list the period by category. */
export default async function Expenses({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; p?: string; invoice?: string }> }) {
  const user = await requireFeature("finance");
  const ab = abilities(user);
  if (!ab.extra("finance", "expenses")) redirect("/finance");
  const a = actorOf(user);
  const t = await getTranslations("finance");
  const dt = await getDates();
  const locale = await getLocale();
  const sp = await searchParams;
  const per = periodOf(sp);
  const invoices = await invoiceChoices(a);
  const [accounts, rows, suppliers, cfg] = [await listAccounts(a), await listExpenses(a, per), await listSuppliers(a), await withActor(a, async (tx) => ({ fin: await getFinanceSettings(tx), cur: (await getCompanySettings(tx)).region.currency }))];
  const name = (x: { nameAr: string; nameEn: string }) => (locale === "ar" ? x.nameAr : x.nameEn);
  const cur = cfg.cur;
  const total = rows.filter((r) => !r.e.voidedAt).reduce((s, r) => s + toMinor(r.e.total, cur), 0);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  return (
    <div className="flex flex-col gap-4">
      <ExpenseForm
        categories={accounts.filter((x) => x.type === "expense" && x.active).map((x) => ({ id: x.id, name: name(x) }))}
        paidFrom={accounts.filter((x) => (x.kind === "bank" || x.kind === "cash") && x.active).sort((x, y) => (x.kind === "bank" ? 0 : 1) - (y.kind === "bank" ? 0 : 1)).map((x) => ({ id: x.id, name: name(x) }))}
        taxed={cfg.fin.vatRegistered}
        today={today}
        suppliers={suppliers.map((s) => s.name)}
        invoices={invoices.map((i) => ({ id: i.id, name: `${i.number ?? ""} · ${i.buyer.name ?? ""}` }))}
        invoiceId={sp.invoice}
      />
      <PeriodBar path="/finance/expenses" {...per} />
      <p className="text-sm">{t("ex_total")}: <Money v={total} cur={cur} locale={locale} className="font-bold" /></p>
      {rows.length === 0 ? (
        <p className="rounded-[14px] border border-dashed border-line p-8 text-center text-sm text-muted">{t("ex_none")}</p>
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
          <table className="stack w-full text-sm">
            <thead className="bg-background text-xs text-muted">
              <tr>
                <th className="px-3 py-2.5 text-start font-medium">{t("pay_date")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("ex_category")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("ex_supplier")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("ex_jobCol")}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t("ex_attachment")}</th>
                <th className="px-3 py-2.5 text-end font-medium">{t("vat")}</th>
                <th className="px-3 py-2.5 text-end font-medium">{t("total")}</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {rows.map(({ e, account, accountEn, invoice }) => (
                <tr key={e.id} className={`border-t border-line-soft ${e.voidedAt ? "opacity-50" : ""}`}>
                  <td data-label={t("pay_date")} className="px-3 py-2.5">{dt.day(e.date)}</td>
                  <td data-label={t("ex_category")} className="px-3 py-2.5">{locale === "ar" ? account : accountEn}{e.note ? <span className="block text-xs text-subtle">{e.note}</span> : null}</td>
                  <td data-label={t("ex_supplier")} className="px-3 py-2.5">{e.supplierName ?? "—"}{e.reference ? <span className="block text-xs text-subtle">{e.reference}</span> : null}</td>
                  <td data-label={t("ex_jobCol")} className="px-3 py-2.5">{e.docId ? <Link href={`/finance/docs/${e.docId}`} dir="ltr" className="text-brand underline">{invoice}</Link> : "—"}</td>
                  <td data-label={t("ex_attachment")} className="px-3 py-2.5">{e.attachmentPath ? <a href={`/api/finance/expense/${e.id}/file`} target="_blank" rel="noreferrer" className="text-brand underline">{t("ex_attachment")}</a> : "—"}</td>
                  <td data-label={t("vat")} className="px-3 py-2.5 text-end"><Money v={e.tax} cur={cur} locale={locale} /></td>
                  <td data-label={t("total")} className="px-3 py-2.5 text-end"><Money v={e.total} cur={cur} locale={locale} className={e.voidedAt ? "line-through" : "font-semibold"} /></td>
                  <td className="px-3 py-2.5 text-end">{e.voidedAt ? <span className="text-xs text-red-700">{t("voided", { reason: e.voidReason ?? "" })}</span> : ab.extra("finance", "void") && <VoidExpense id={e.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
