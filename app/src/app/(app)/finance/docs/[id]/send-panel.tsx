"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { formatPhone } from "@/lib/ui/phone";
import { sendDocAction, sendDraftAction } from "../../actions";

type Draft = Awaited<ReturnType<typeof sendDraftAction>>;
const field = "w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";

/**
 * Sending a document, or a payment reminder, in two steps: write it, then read exactly what the customer will get and
 * agree to it. Nothing leaves before the second button (order of 2027-01-02, item 7).
 */
export function SendPanel({ id, link, reminder, lastReminder, onClose }: { id: string; link: string; reminder: boolean; lastReminder: string | null; onClose: (done?: string) => void }) {
  const t = useTranslations("finance");
  const router = useRouter();
  const [d, setD] = useState<Draft | null>(null);
  const [channel, setChannel] = useState<"whatsapp" | "email">("whatsapp");
  const [text, setText] = useState("");
  const [email, setEmail] = useState("");
  const [review, setReview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => {
    sendDraftAction(id)
      .then((r) => {
        setD(r);
        setText(reminder ? r.reminder : r.document);
        setEmail(r.email);
        if (!r.phone || (r.dnd && !reminder)) setChannel("email");
      })
      .catch(() => setError(t("sp_failed")));
  }, [id, reminder, t]);

  const blocked = !d ? null : d.dnd && (reminder || channel === "whatsapp") ? t("sp_dnd") : channel === "whatsapp" && !d.phone ? t("sp_noPhone") : null;
  const needText = reminder && !text.trim();
  const needMail = channel === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const to = channel === "email" ? email.trim() : d?.phone ? formatPhone(d.phone) : "";
  const send = () =>
    start(async () => {
      setError(null);
      const r = await sendDocAction(id, { kind: reminder ? "reminder" : "document", channel, text, email, approved: true });
      if (!r.ok) {
        setReview(false);
        return setError(r.error);
      }
      onClose(channel === "email" ? t("sp_mailed") : t("sp_queued", { at: r.data?.at ?? "" }));
      router.refresh();
    });
  const btn = "h-10 rounded-[10px] border border-line bg-surface px-4 text-sm hover:bg-background disabled:opacity-60";
  const primary = "h-10 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-60";
  return (
    <section aria-label={t(reminder ? "sp_remind" : "sp_send")} className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4 print:hidden">
      <h2 className="font-semibold">{t(reminder ? "sp_remind" : "sp_send")}</h2>
      {lastReminder && reminder && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{t("sp_last", { at: lastReminder })}</p>}
      {!d && !error && <p className="text-sm text-muted">…</p>}
      {d && !review && (
        <>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">{t("sp_channel")}</legend>
            {(["whatsapp", "email"] as const).map((c) => (
              <label key={c} className={`flex h-10 cursor-pointer items-center gap-2 rounded-[10px] border px-3 text-sm ${channel === c ? "border-brand bg-brand-soft font-semibold text-brand-dark" : "border-line"}`}>
                <input type="radio" name="channel" checked={channel === c} onChange={() => setChannel(c)} className="accent-brand" />
                {t(`sp_${c}`)}
              </label>
            ))}
          </fieldset>
          {channel === "email" ? (
            <label className="flex flex-col gap-1 text-sm">
              {t("sp_email")}
              <input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className={`${field} h-10`} />
            </label>
          ) : (
            d.phone && <p className="text-sm">{t("sp_to")}: <bdi dir="ltr" className="font-semibold">{formatPhone(d.phone)}</bdi></p>
          )}
          <label className="flex flex-col gap-1 text-sm">
            {t(reminder ? "sp_textMust" : "sp_text")}
            <textarea rows={4} value={text} maxLength={3000} onChange={(e) => setText(e.target.value)} className={`${field} py-2`} />
            <span className="text-xs text-subtle">{t(reminder ? "sp_textHintRemind" : "sp_textHint")}</span>
          </label>
          {blocked && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{blocked}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => onClose()} className={btn}>{t("act_cancel")}</button>
            <button type="button" disabled={!!blocked || needText || needMail} onClick={() => setReview(true)} className={primary}>{t("sp_review")}</button>
          </div>
        </>
      )}
      {d && review && (
        <>
          <p className="text-sm">{t(channel === "email" ? "sp_willMail" : "sp_willSend")} <bdi dir="ltr" className="font-semibold">{to}</bdi></p>
          <div className={`max-w-md whitespace-pre-wrap break-words rounded-xl p-3 text-sm leading-6 ${channel === "email" ? "border border-line bg-background" : "bg-bubble-out"}`}>
            {text.trim() && <>{text.trim()}{"\n"}</>}
            <bdi dir="ltr" className="break-all text-sky-800">{link}</bdi>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" disabled={pending} onClick={() => setReview(false)} className={btn}>{t("sp_back")}</button>
            <button type="button" disabled={pending} onClick={send} className={primary}>{t(reminder ? "sp_agreeRemind" : "sp_agree")}</button>
          </div>
        </>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    </section>
  );
}
