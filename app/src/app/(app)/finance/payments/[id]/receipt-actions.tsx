"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { sendReceiptAction } from "../../actions";

const btn = "h-9 rounded-[10px] border border-line bg-surface px-3 text-sm hover:bg-background disabled:opacity-60";

export function ReceiptActions({ paymentId, link, canSend }: { paymentId: string; link: string; canSend: boolean }) {
  const t = useTranslations("finance");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="flex flex-col gap-2 print:hidden">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => window.print()} className={btn}>{t("act_print")}</button>
        <button type="button" onClick={() => navigator.clipboard.writeText(link).then(() => setMsg({ ok: true, text: t("act_copied") }))} className={btn}>{t("act_copy")}</button>
        {canSend && (
          <button
            type="button"
            disabled={pending}
            onClick={() => start(async () => { const r = await sendReceiptAction(paymentId); setMsg(r.ok ? { ok: true, text: t("act_queued") } : { ok: false, text: r.error }); })}
            className={btn}
          >
            {t("act_whatsapp")}
          </button>
        )}
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</p>}
    </div>
  );
}
