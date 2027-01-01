"use client";
import { DateInput } from "@/components/date-input";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { confirmDeliveryAction, creditNoteAction, deleteDraftAction, issueAction, voidDeliveryAction, paymentAction, quoteOutcomeAction, toInvoiceAction, voidPaymentAction } from "../../actions";
import { SendPanel } from "./send-panel";

type R = { ok: true; data?: { id: string } } | { ok: false; error: string };
type Panel = null | "send" | "remind" | "issue" | "delete" | "reject" | "received" | "voidDelivery" | "pay" | "credit" | { voidPayment: string };

const btn = "h-9 rounded-[10px] border border-line bg-surface px-3 text-sm hover:bg-background disabled:opacity-60";
const primary = "h-9 rounded-[10px] bg-brand px-3 text-sm font-semibold text-brand-ink disabled:opacity-60";
const field = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";

export type DocActionsProps = {
  id: string;
  kind: string;
  status: string;
  link: string;
  canWrite: boolean;
  canVoid: boolean;
  hasContact: boolean;
  /** Invoice: how much of it went out on delivery notes. */
  delivery: "none" | "partial" | "full" | null;
  balance: string;
  today: string;
  accounts: { id: string; name: string; kind: string }[];
  methods: string[];
  invoiceId: string | null;
  /** The company has not finished its invoicing setup: a draft cannot be issued. */
  blocked: boolean;
  /** A discount above this person's cap is waiting for a manager. */
  needsApproval: boolean;
  /** When the customer was last reminded to pay. */
  lastReminder: string | null;
};

/** Everything that can be done to a document, shown only when it applies. */
export function DocActions(p: DocActionsProps) {
  const t = useTranslations("finance");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [panel, setPanel] = useState<Panel>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [text, setText] = useState("");

  const run = (fn: () => Promise<R>, after?: (r: R & { ok: true }) => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error);
      setPanel(null);
      setText("");
      if (after) after(r);
      else router.refresh();
    });
  const copy = async () => {
    await navigator.clipboard.writeText(p.link).catch(() => undefined);
    setNote(t("act_copied"));
  };

  const isDraft = p.status === "draft";
  const issued = !isDraft && p.status !== "void";
  const confirmBox = (msg: string | null, onOk: () => void, needText?: string) => (
    <div className="flex flex-col gap-3 rounded-[14px] border border-amber-300 bg-amber-50 p-4">
      {msg && <p className="text-sm text-amber-900">{msg}</p>}
      {needText && (
        <label className="flex flex-col gap-1 text-sm">
          {needText}
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} className={field} />
        </label>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setPanel(null)} className={btn}>{t("act_cancel")}</button>
        <button type="button" disabled={pending} onClick={onOk} className={primary}>{t("act_confirm")}</button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-3 print:hidden">
      <div className="flex flex-wrap gap-2">
        {p.canWrite && isDraft && (
          <>
            <Link href={`/finance/docs/${p.id}/edit`} className={`${btn} flex items-center`}>{t("act_edit")}</Link>
            <button type="button" disabled={p.blocked || p.needsApproval} title={p.needsApproval ? t("dc_waitIssue") : undefined} onClick={() => setPanel("issue")} className={primary}>{t("act_issue")}</button>
          </>
        )}
        {!isDraft && (
          <>
            <button type="button" onClick={() => window.print()} className={btn}>{t("act_print")}</button>
            <button type="button" onClick={copy} className={btn}>{t("act_copy")}</button>
            {p.canWrite && p.hasContact && p.status !== "void" && <button type="button" onClick={() => (setNote(null), setPanel("send"))} className={btn}>{t("sp_send")}</button>}
          </>
        )}
        {p.canWrite && p.kind === "quote" && p.status === "sent" && (
          <>
            <button type="button" disabled={pending} onClick={() => run(() => quoteOutcomeAction(p.id, "accepted"))} className={btn}>{t("act_accept")}</button>
            <button type="button" onClick={() => setPanel("reject")} className={btn}>{t("act_reject")}</button>
          </>
        )}
        {p.canWrite && p.kind === "quote" && (p.status === "sent" || p.status === "accepted" || p.status === "expired") && (
          p.invoiceId ? (
            <Link href={`/finance/docs/${p.invoiceId}`} className={`${btn} flex items-center`}>{t("kind_invoice")}</Link>
          ) : (
            <button type="button" disabled={pending} onClick={() => run(() => toInvoiceAction(p.id), (r) => router.push(`/finance/docs/${r.data!.id}/edit`))} className={primary}>{t("act_toInvoice")}</button>
          )
        )}
        {p.canWrite && p.kind === "invoice" && issued && (p.status === "issued" || p.status === "partially_paid") && <button type="button" onClick={() => setPanel("pay")} className={primary}>{t("act_payment")}</button>}
        {p.canWrite && p.hasContact && p.kind === "invoice" && (p.status === "issued" || p.status === "partially_paid") && <button type="button" onClick={() => (setNote(null), setPanel("remind"))} className={btn}>{t("sp_remind")}</button>}
        {p.canWrite && p.kind === "invoice" && issued && p.delivery !== "full" && <Link href={`/finance/deliveries/new?invoice=${p.id}`} className={`${btn} flex items-center`}>{t("act_newDelivery")}</Link>}
        {p.canWrite && p.kind === "delivery" && p.status === "issued" && <button type="button" onClick={() => setPanel("received")} className={primary}>{t("act_received")}</button>}
        {p.canVoid && p.kind === "delivery" && p.status !== "void" && <button type="button" onClick={() => setPanel("voidDelivery")} className={`${btn} text-red-700`}>{t("act_voidDelivery")}</button>}
        {p.canVoid && p.kind === "invoice" && issued && <button type="button" onClick={() => setPanel("credit")} className={`${btn} text-red-700`}>{t("act_credit")}</button>}
        {p.canWrite && isDraft && <button type="button" onClick={() => setPanel("delete")} className={`${btn} text-red-700`}>{t("act_delete")}</button>}
      </div>
      {note && <p role="status" className="text-sm text-emerald-700">{note}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {(panel === "send" || panel === "remind") && <SendPanel key={panel} id={p.id} link={p.link} reminder={panel === "remind"} lastReminder={p.lastReminder} onClose={(done) => (setPanel(null), setNote(done ?? null))} />}
      {panel === "issue" && confirmBox(t("ed_issueWarn"), () => run(() => issueAction(p.id)))}
      {panel === "delete" && confirmBox(null, () => run(() => deleteDraftAction(p.id), () => router.push(p.kind === "quote" ? "/finance/quotes" : "/finance/invoices")))}
      {panel === "reject" && confirmBox(null, () => run(() => quoteOutcomeAction(p.id, "rejected", text)), t("act_reason"))}
      {panel === "received" && confirmBox(t("act_receivedHelp"), () => run(() => confirmDeliveryAction(p.id, text)), t("act_receivedBy"))}
      {panel === "voidDelivery" && confirmBox(null, () => run(() => voidDeliveryAction(p.id, text)), t("act_reason"))}
      {panel === "credit" && confirmBox(t("act_creditHelp"), () => run(() => creditNoteAction(p.id, text), (r) => router.push(`/finance/docs/${r.data!.id}`)), t("act_reason"))}
      {typeof panel === "object" && panel && "voidPayment" in panel && confirmBox(null, () => run(() => voidPaymentAction(panel.voidPayment, p.id, text)), t("act_reason"))}

      {panel === "pay" && (
        <form
          className="grid gap-3 rounded-[14px] border border-line bg-surface p-4 sm:grid-cols-2"
          action={(f) => run(() => paymentAction(p.id, f))}
        >
          <label className="flex flex-col gap-1 text-sm">
            {t("pay_amount")}
            <input name="amount" required inputMode="decimal" dir="ltr" defaultValue={p.balance} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("pay_date")}
            <DateInput name="date" defaultValue={p.today} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("pay_method")}
            <select name="method" defaultValue="bank_transfer" className={field}>
              {p.methods.map((m) => <option key={m} value={m}>{t(`m_${m}`)}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("pay_account")}
            <select name="accountId" className={field}>
              <option value="">{t("m_bank_transfer")} / {t("m_cash")}</option>
              {p.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("pay_ref")}
            <input name="reference" className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("pay_note")}
            <input name="note" className={field} />
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" onClick={() => setPanel(null)} className={btn}>{t("act_cancel")}</button>
            <button disabled={pending} className={primary}>{t("pay_save")}</button>
          </div>
        </form>
      )}
    </div>
  );
}

/** A small button to void one payment (opens the reason box in DocActions' place). */
export function VoidPaymentButton({ paymentId, docId }: { paymentId: string; docId: string }) {
  const t = useTranslations("finance");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="text-xs text-red-700 underline">{t("act_voidPayment")}</button>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <input aria-label={t("act_reason")} placeholder={t("act_reason")} value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 rounded-lg border border-line px-2 text-xs" />
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await voidPaymentAction(paymentId, docId, reason);
            if (!r.ok) return setError(r.error);
            setOpen(false);
            router.refresh();
          })
        }
        className="h-8 rounded-lg bg-red-700 px-2 text-xs text-white"
      >
        {t("act_confirm")}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="text-xs text-muted">{t("act_cancel")}</button>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </span>
  );
}
