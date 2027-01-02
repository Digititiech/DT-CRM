"use client";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { getOutbox, type OutItem } from "@/lib/client/outbox";
import { useDates } from "@/lib/use-dates";
import { VoicePlayer } from "./voice";

/** Why a message did not go, in the person's language: our own reasons by name, anything else as one sentence. */
export function whyNot(t: ReturnType<typeof useTranslations<"inbox">>, e?: string | null) {
  if (e === "you are not assigned to this number" || e === "no number to send from") return t("noNumber");
  if (e === "schedule time must be in the future") return t("err.past");
  if (e?.includes("16 MB")) return t("err.big");
  if (e === "network") return t("outbox.noNetwork");
  if (e === "unauthorized") return t("outbox.signedOut");
  if (e === "forbidden") return t("outbox.forbidden");
  // Writing first, and the official channels (lib/inbox/first-contact.ts).
  const [code, n] = (e ?? "").split(":");
  if (code === "new_chat_cap") return t("first.cap", { n });
  if (code === "new_chat_gap") return t("first.gap", { n });
  if (code === "new_chat_unanswered") return t("first.unanswered", { n });
  if (code === "new_chat_permission") return t("first.permission");
  if (code === "customer_dnd") return t("first.dnd");
  if (code === "template_needed") return t("first.template");
  if (code === "never_wrote" || code === "window_closed") return t("first.window");
  return t("err.send");
}

/** A message or file on its way, in its place in the chat: what it is, how far it is, and cancel or try again. */
export function Outgoing({ m }: { m: OutItem }) {
  const t = useTranslations("inbox");
  const dt = useDates();
  const pct = Math.min(99, Math.round(m.progress * 100));
  const text = m.kind === "text";
  const mb = (n: number) => (n / 1024 / 1024).toFixed(1);
  const failed = m.state === "failed";
  const status =
    text && (m.state === "queued" || m.state === "uploading" || m.state === "sending") ? t("sending")
    : m.state === "uploading" ? t("outbox.uploading", { done: mb(m.size * m.progress), total: mb(m.size) })
    : m.state === "sending" ? t(m.scheduled ? "outbox.saving" : "outbox.sending")
    : m.state === "waiting" ? t("outbox.waiting")
    : m.state === "queued" ? t("outbox.queued")
    : m.state === "done" ? t("sent") : "";
  // Once our side has the whole file it is going out; only before that can it still be stopped.
  const stoppable = m.state === "queued" || m.state === "uploading" || m.state === "waiting";
  const ring = (
    <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-black/60 text-white">
      <svg viewBox="0 0 48 48" aria-hidden="true" className={`absolute inset-0 -rotate-90 ${m.state === "uploading" ? "" : "motion-safe:animate-spin"}`}>
        <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
        <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" pathLength={100} strokeDasharray={`${m.state === "uploading" ? Math.max(2, pct) : 25} 100`} />
      </svg>
      {stoppable ? (
        <button type="button" onClick={() => getOutbox().drop(m.id)} aria-label={`${t("outbox.cancel")}: ${m.name}`} title={t("outbox.cancel")} className="relative flex h-full w-full items-center justify-center rounded-full"><Icon name="close" size={18} /></button>
      ) : null}
    </span>
  );
  const visual = m.kind === "image" || m.kind === "video";
  return (
    <li className="group flex flex-row-reverse items-start gap-2" data-outgoing={m.state}>
      <div className={`max-w-[75%] rounded-2xl rounded-se-sm bg-bubble-out px-3.5 py-2 shadow-[0_1px_1px_rgba(0,0,0,.06)] md:max-w-[62%] ${failed ? "ring-1 ring-red-300" : ""}`}>
        {text ? null : visual ? (
          <span className="relative mb-1 block min-h-24 min-w-32 overflow-hidden rounded-lg bg-black/80">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {m.kind === "image" ? <img src={m.url} alt={m.name} className="max-h-72" /> : <video src={`${m.url}#t=0.1`} muted playsInline preload="metadata" className="pointer-events-none max-h-72" />}
            {!failed && m.state !== "done" && <span className="absolute inset-0 flex items-center justify-center bg-black/25">{ring}</span>}
          </span>
        ) : (
          <span className="mb-1 flex items-center gap-2.5">
            {!failed && m.state !== "done" && ring}
            {m.voice ? <VoicePlayer src={m.url} seconds={m.seconds} /> : <bdi className="min-w-0 break-all text-[13px] font-semibold">{m.name}</bdi>}
          </span>
        )}
        {m.caption && <p dir="auto" className="whitespace-pre-wrap break-words leading-relaxed">{m.caption}</p>}
        {failed ? (
          <div role="alert" className="mt-1 text-xs text-red-800">
            <p>{whyNot(t, m.error)}</p>
            <span className="mt-1.5 flex gap-2">
              <button type="button" onClick={() => getOutbox().retry(m.id)} className="h-8 rounded-lg bg-red-700 px-3 font-semibold text-white">{t("outbox.retry")}</button>
              <button type="button" onClick={() => getOutbox().drop(m.id)} className="h-8 rounded-lg border border-red-300 bg-surface px-3 font-semibold">{t("outbox.remove")}</button>
            </span>
          </div>
        ) : (
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-subtle">
            <span>{status}</span>
            <span className="ms-auto">{dt.time(m.at)}</span>
            {m.state !== "done" && <Icon name="clockface" size={12} />}
          </div>
        )}
      </div>
    </li>
  );
}
