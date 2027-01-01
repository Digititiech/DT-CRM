import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature, abilities } from "@/lib/guard";
import { getDoc, listAccounts, METHODS, docLink, designFor, deliveryStatus, jobProfit, jobExpenses } from "@/lib/finance/service";
import { formatMoney } from "@/lib/finance/money";
import { JobProfit } from "./job-profit";
import { fromMinor, toMinor } from "@/lib/finance/money";
import { baseUrl } from "@/lib/mail/password-links";
import { DocSheet } from "../../_ui/doc-sheet";
import { Money, StatusBadge, shownStatus } from "../../_ui/bits";
import { withActor } from "@/db/client";
import { financeGaps } from "@/lib/finance/readiness";
import { SetupNotice } from "../../_ui/setup-notice";
import { DocActions, VoidPaymentButton } from "./doc-actions";
import { DiscountPanel } from "./discount-panel";
import { discountGate, discountNames, round } from "@/lib/finance/discount";
import { sentLog } from "@/lib/finance/sending";
import { formatPhone } from "@/lib/ui/phone";

/** One quote, invoice or credit note: the printable sheet, its actions, payments and history. */
export default async function DocPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireFeature("finance");
  const { id } = await params;
  const a = actorOf(user);
  const ab = abilities(user);
  const r = await getDoc(a, id).catch(() => null);
  if (!r) notFound();
  const t = await getTranslations("finance");
  const dt = await getDates();
  const locale = await getLocale();
  const { doc, lines, payments, related } = r;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date());
  const st = shownStatus(doc, today);
  const gaps = doc.status === "draft" ? await withActor(a, financeGaps) : [];
  const { design } = await designFor(a);
  const off = toMinor(doc.discountTotal, doc.currency) > 0 && (doc.kind === "quote" || doc.kind === "invoice") ? await withActor(a, async (tx) => ({ ...(await discountGate(tx, a, doc)), ...(await discountNames(tx, doc)) })) : null;
  const sent = doc.status === "draft" ? [] : await sentLog(a, doc.id);
  const dstate = doc.kind === "invoice" && doc.status !== "draft" ? await deliveryStatus(a, doc.id) : null;
  const showJob = doc.kind === "invoice" && doc.status !== "draft" && ab.extra("finance", "expenses");
  const [job] = showJob ? await jobProfit(a, { docId: doc.id }) : [];
  const jobEx = showJob ? await jobExpenses(a, doc.id) : null;
  const fm = (v: number | string) => formatMoney(typeof v === "number" ? v : toMinor(v, doc.currency), doc.currency, locale === "ar" ? "ar" : "en");
  const accounts = (await listAccounts(a)).filter((x) => (x.kind === "cash" || x.kind === "bank") && x.active);
  const source = related.find((x) => x.id === doc.sourceDocId);
  const invoice = doc.kind === "quote" ? related.find((x) => x.kind === "invoice") : undefined;
  const at = (d: Date | null) => (d ? dt.at(d) : "");
  const cur = doc.currency;
  const balance = fromMinor(toMinor(doc.total, cur) - toMinor(doc.paidTotal, cur), cur);
  const back = doc.kind === "quote" ? "/finance/quotes" : doc.kind === "delivery" ? "/finance/deliveries" : "/finance/invoices";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href={back} className="text-sm text-muted hover:text-brand">{t(doc.kind === "quote" ? "tab_quotes" : doc.kind === "delivery" ? "tab_deliveries" : "tab_invoices")}</Link>
        <span className="text-subtle">/</span>
        <span dir="ltr" className="font-semibold">{doc.number ?? t("draftNo")}</span>
        <StatusBadge status={st} label={t(`st_${st}`)} />
        {doc.workItemId && <Link href={`/work/item/${doc.workItemId}`} className="text-sm text-brand underline">{t("ed_card")}</Link>}
        {doc.contactId && <Link href={`/contacts/${doc.contactId}`} className="text-sm text-brand underline">{doc.buyer.name}</Link>}
        {doc.contactId && <Link href={`/finance/statement/${doc.contactId}`} className="text-sm text-brand underline">{t("stm_title")}</Link>}
      </div>
      {gaps.length > 0 && <SetupNotice gaps={gaps} admin={user.role === "admin"} back={`/finance/docs/${doc.id}`} />}
      <DocActions
        blocked={gaps.length > 0}
        id={doc.id}
        kind={doc.kind}
        status={doc.status}
        link={docLink(baseUrl(), doc.publicToken)}
        canWrite={ab.can("finance", "write")}
        canVoid={ab.extra("finance", "void")}
        hasContact={!!doc.contactId}
        delivery={dstate?.state ?? null}
        balance={balance}
        today={today}
        accounts={accounts.map((x) => ({ id: x.id, name: locale === "ar" ? x.nameAr : x.nameEn, kind: x.kind ?? "" }))}
        methods={[...METHODS]}
        invoiceId={invoice?.id ?? null}
        needsApproval={!!off && off.over && !off.approved}
        lastReminder={at(sent.find((x) => x.kind === "reminder")?.createdAt ?? null) || null}
      />
      {off && (
        <DiscountPanel
          key={`${doc.discountState}-${doc.discountTotal}`}
          id={doc.id}
          d={{ pct: round(off.pct), amount: fm(doc.discountTotal), cap: off.cap, over: off.over, approved: off.approved, canApprove: off.canApprove, canWrite: ab.can("finance", "write"), draft: doc.status === "draft", state: doc.discountState, reason: doc.discountReason, askedBy: off.askedBy, askedAt: at(doc.discountAskedAt), decidedBy: off.decidedBy, decidedAt: at(doc.discountDecidedAt), note: doc.discountNote }}
        />
      )}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <DocSheet doc={doc} lines={lines} locale={locale} sourceNumber={source?.number} design={design} assets={{ logo: `/api/d/${doc.publicToken}/logo`, stamp: design.stamp ? `/api/finance/asset/stamp?v=${encodeURIComponent(design.stamp.slice(-16))}` : null }} />
        </div>
        <aside className="flex w-full flex-col gap-4 lg:w-80 print:hidden">
          {doc.kind === "invoice" && doc.status !== "draft" && (
            <section className="rounded-[14px] border border-line bg-surface p-4">
              <h2 className="mb-2 font-semibold">{t("payments")}</h2>
              {payments.length === 0 && <p className="text-sm text-muted">{t("noPayments")}</p>}
              <ul className="flex flex-col gap-2.5 text-sm">
                {payments.map(({ p, account }) => (
                  <li key={p.id} className={`flex flex-col gap-0.5 ${p.voidedAt ? "opacity-60" : ""}`}>
                    <div className="flex items-center justify-between gap-2">
                      <Money v={p.amount} cur={cur} locale={locale} className={`font-semibold ${p.voidedAt ? "line-through" : ""}`} />
                      <span className="text-xs text-muted">{dt.day(p.date)}</span>
                    </div>
                    <span className="text-xs text-gray-600">{t(`m_${p.method}`)} · {account}{p.reference ? ` · ${p.reference}` : ""}</span>
                    {p.number && <Link href={`/finance/payments/${p.id}`} className="text-xs text-brand underline">{t("receipt")} <span dir="ltr">{p.number}</span></Link>}
                    {p.voidedAt ? <span className="text-xs text-red-700">{t("voided", { reason: p.voidReason ?? "" })}</span> : ab.extra("finance", "void") && <VoidPaymentButton paymentId={p.id} docId={doc.id} />}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {job && jobEx && (
            <JobProfit
              docId={doc.id}
              revenue={fm(job.revenue)}
              costs={fm(job.costs)}
              profit={fm(job.profit)}
              margin={job.margin}
              tied={jobEx.tied.filter((x) => !x.e.voidedAt).map((x) => ({ id: x.e.id, label: [x.e.date, locale === "ar" ? x.account : x.accountEn, x.e.supplierName].filter(Boolean).join(" · "), amount: fm(x.e.net) }))}
              free={jobEx.free.map((x) => ({ id: x.id, label: `${x.date} · ${x.account}${x.supplierName ? ` · ${x.supplierName}` : ""} · ${fm(x.net)}` }))}
              canEdit={ab.can("finance", "write")}
            />
          )}
          {sent.length > 0 && (
            <section className="rounded-[14px] border border-line bg-surface p-4 text-sm">
              <h2 className="mb-2 font-semibold">{t("sp_log")}</h2>
              <ul className="flex flex-col gap-2.5">
                {sent.map((x) => (
                  <li key={x.id}>
                    <details>
                      <summary className="cursor-pointer">
                        {t(x.kind === "reminder" ? "sp_wasReminder" : "sp_wasDocument")} · {t(`sp_${x.channel}`)}
                        <span className="block text-xs text-muted">{at(x.createdAt)}{x.sentByName ? ` · ${x.sentByName}` : ` · ${t("sp_auto")}`}</span>
                      </summary>
                      <p className="mt-1 text-xs text-muted"><bdi dir="ltr">{x.channel === "email" ? x.sentTo : formatPhone(x.sentTo)}</bdi></p>
                      <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-background p-2 text-xs">{x.body}</p>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {dstate && (
            <section className="rounded-[14px] border border-line bg-surface p-4 text-sm">
              <h2 className="mb-2 font-semibold">{t("deliveryTitle")} · <span className="font-normal">{t(`dstate_${dstate.state}`)}</span></h2>
              <ul className="flex flex-col gap-1 text-xs text-gray-700">
                {dstate.lines.map((l) => (
                  <li key={l.lineId} className="flex justify-between gap-2">
                    <span className="truncate">{l.description}</span>
                    <span dir="ltr" className="tabular-nums">{l.delivered} / {l.ordered}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(doc.viewedAt || doc.acceptedAt || doc.rejectedAt || doc.deliveredAt || related.length > 0) && (
            <section className="flex flex-col gap-2 rounded-[14px] border border-line bg-surface p-4 text-sm">
              {doc.viewedAt && <p className="text-gray-700">{t("viewed", { at: at(doc.viewedAt) })}</p>}
              {doc.acceptedAt && <p className="text-emerald-700">{doc.acceptedBy === "staff" ? t("acceptedStaff", { at: at(doc.acceptedAt) }) : t("acceptedBy", { who: doc.acceptedBy ?? "", at: at(doc.acceptedAt) })}</p>}
              {doc.rejectedAt && <p className="text-red-700">{t("rejectedAt", { at: at(doc.rejectedAt) })}{doc.rejectReason ? `: ${doc.rejectReason}` : ""}</p>}
              {doc.deliveredAt && <p className="text-gray-700">{t("delivered", { at: at(doc.deliveredAt) })}{doc.deliveryNote ? ` — ${doc.deliveryNote}` : ""}</p>}
              {related.length > 0 && (
                <div>
                  <h3 className="mb-1 font-semibold">{t("related")}</h3>
                  <ul className="flex flex-col gap-1">
                    {related.map((x) => (
                      <li key={x.id}>
                        <Link href={`/finance/docs/${x.id}`} className="text-brand underline">{t(`kind_${x.kind}`)} <span dir="ltr">{x.number ?? t("draftNo")}</span></Link> · {t(`st_${x.status}`)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
