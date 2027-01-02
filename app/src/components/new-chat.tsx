"use client";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { newChatOptionsAction, startChatAction } from "@/app/(app)/contacts/new-chat-actions";
import { formatPhone } from "@/lib/ui/phone";
import { ChatDrawer } from "./chat-drawer";

type Options = Awaited<ReturnType<typeof newChatOptionsAction>>;
const WHY: Record<string, string> = { new_chat_permission: "permission", customer_dnd: "dnd", number_down: "down", no_phone: "noPhone", not_responsible: "notYours", "customer not found": "gone", "no number to send from": "noNumber", "you are not assigned to this number": "noNumber" };

/**
 * «محادثة جديدة» on a customer's page and in the customers list: pick the number, then the chat opens beside the page,
 * empty or as it was. Nothing is sent from here (owner, 2027-01-02).
 */
export function NewChatButton({ contactId, name, className, children, label }: { contactId: string; name: string; className: string; children: ReactNode; label: string }) {
  const t = useTranslations("newChat");
  const box = useRef<HTMLDialogElement>(null);
  const [asking, setAsking] = useState(false);
  const [o, setO] = useState<Options | null>(null);
  const [pick, setPick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [chat, setChat] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const why = (k: string) => t(`why_${WHY[k] ?? "failed"}` as "why_failed");
  useEffect(() => {
    if (asking) box.current?.showModal();
  }, [asking]);
  const open = () => {
    setO(null);
    setError(null);
    setAsking(true);
    start(async () => {
      const r = await newChatOptionsAction(contactId).catch(() => null);
      if (!r) return setError(t("why_failed"));
      setO(r);
      const ok = r.numbers.filter((n) => n.connected || n.current);
      setPick((ok.find((n) => n.current && n.isDefault) ?? ok.find((n) => n.isDefault) ?? ok.find((n) => n.current) ?? ok[0])?.id ?? "");
    });
  };
  const go = () =>
    start(async () => {
      setError(null);
      const r = await startChatAction(contactId, pick).catch(() => ({ ok: false as const, error: "failed" }));
      if (!r.ok) return setError(why(r.error));
      setAsking(false);
      setChat(r.id);
    });
  const chosen = o?.numbers.find((n) => n.id === pick);
  return (
    <>
      <button type="button" onClick={(e) => (e.stopPropagation(), open())} title={label} aria-haspopup="dialog" className={className}>{children}</button>
      {asking &&
        createPortal(
          <dialog ref={box} onClose={() => setAsking(false)} onClick={(e) => e.target === box.current && setAsking(false)} aria-labelledby="new-chat-title" className="m-auto w-[min(440px,calc(100vw-24px))] rounded-2xl border border-line bg-surface p-5 text-start text-foreground backdrop:bg-black/30">
            <h2 id="new-chat-title" className="text-lg font-bold">{t("title", { name })}</h2>
            {!o && !error && <p role="status" className="mt-3 text-sm text-muted">{t("loading")}</p>}
            {o && o.why && <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{why(o.why)}</p>}
            {o && !o.why && (
              <fieldset className="mt-3 flex max-h-[55vh] flex-col gap-2 overflow-y-auto">
                <legend className="mb-2 text-sm text-muted">{t(o.chats ? "pickHave" : "pick")}</legend>
                {o.numbers.map((n) => {
                  const off = !n.connected && !n.current;
                  return (
                    <label key={n.id} className={`flex items-start gap-3 rounded-[10px] border p-3 text-sm ${off ? "opacity-60" : "cursor-pointer"} ${pick === n.id ? "border-brand bg-brand-soft" : "border-line"}`}>
                      <input type="radio" name="new-chat-number" value={n.id} disabled={off} checked={pick === n.id} onChange={() => setPick(n.id)} className="mt-1 h-4 w-4 accent-brand" />
                      <span className="min-w-0">
                        <span className="block font-semibold">{n.label} {n.phone && <bdi dir="ltr" className="font-normal text-muted">{formatPhone(n.phone)}</bdi>}</span>
                        <span className="block text-xs text-muted">{t(n.channel === "whatsapp_meta" ? "official" : "qr")}</span>
                        {n.current && <span className="block text-xs text-brand-dark">{t("current")}</span>}
                        {!n.connected && <span className="block text-xs text-red-800">{t("down")}</span>}
                        {n.needsTemplate && <span className="block text-xs text-amber-900">{t("template")}</span>}
                        {n.left !== null && <span className={`block text-xs ${n.left ? "text-muted" : "text-red-800"}`}>{n.left ? t("left", { left: n.left, cap: n.cap ?? 0 }) : t("noneLeft", { cap: n.cap ?? 0 })}</span>}
                      </span>
                    </label>
                  );
                })}
              </fieldset>
            )}
            {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            {o && !o.why && <p className="mt-3 text-xs text-muted">{t("nothingSent")}</p>}
            <div className="mt-4 flex gap-2">
              {o && !o.why && <button type="button" disabled={!pick || pending} onClick={go} className="h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-60">{t(chosen?.current ? "openIt" : "start")}</button>}
              <button type="button" onClick={() => setAsking(false)} className="h-10 rounded-[10px] border border-line px-4 text-sm font-semibold">{t("close")}</button>
            </div>
          </dialog>,
          document.body,
        )}
      {chat && <ChatDrawer title={name} src={`/chat/${chat}`} full={`/inbox/${chat}`} onClose={() => setChat(null)} />}
    </>
  );
}
