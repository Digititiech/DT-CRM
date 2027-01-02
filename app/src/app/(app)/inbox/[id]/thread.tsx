"use client";
import { DateInput } from "@/components/date-input";
import { useDates } from "@/lib/use-dates";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { cancelScheduledAction, deleteMessagesAction, forwardAction, openedAction, resendAction, sendAction, typingAction } from "../actions";
import { ConfirmDelete } from "@/components/confirm-delete";
import { MediaViewer, type ViewerItem } from "@/components/media-viewer";
import { getOutbox, outboxStore } from "@/lib/client/outbox";
import { MAX_FILE, MAX_FILES } from "@/lib/files/kind";
import { Outgoing, whyNot } from "./outgoing";
import { VoicePlayer, VoiceRecorder } from "./voice";

export type Msg = {
  id: string;
  direction: "in" | "out";
  kind: string;
  body: string | null;
  hasMedia: boolean;
  status: string;
  at: string;
  scheduledAt: string | null;
  replyToId: string | null;
  forwarded: boolean;
  mine: boolean;
  /** A waiting message this user may cancel (theirs, automatic, or any for a manager). */
  cancellable?: boolean;
  senderName: string | null;
  /** In a group chat: who wrote an incoming message. */
  author?: string | null;
  origin?: string | null;
  /** Email chats: the subject, shown when it changes. */
  subject?: string | null;
  /** The number or mailbox it went through. */
  number: { id: string; label: string; email: boolean };
  /** A recorded voice note and its length. */
  voice: boolean;
  seconds: number | null;
  /** Ours: reached the customer's phone, was read by them. Theirs: read by us, by whom, or on the phone. */
  deliveredAt: string | null;
  readAt: string | null;
  readBy: string | null;
  readOnPhone: boolean;
  /** Theirs: the responsible employee has not read it yet. */
  unread: boolean;
};
type SendFrom = { id: string; label: string; down: boolean; email: boolean };

/** WhatsApp formatting: *bold* _italic_ ~strike~ */
function Wa({ text }: { text: string }) {
  const parts = text.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (/^\*[^*]+\*$/.test(p)) return <strong key={i}>{p.slice(1, -1)}</strong>;
        if (/^_[^_]+_$/.test(p)) return <em key={i}>{p.slice(1, -1)}</em>;
        if (/^~[^~]+~$/.test(p)) return <s key={i}>{p.slice(1, -1)}</s>;
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

function Ticks({ status }: { status: string }) {
  const color = status === "read" ? "#53BDEB" : "#6B7280";
  if (status === "failed") return <span className="text-danger">!</span>;
  if (status === "sending") return <Icon name="clock" size={12} />;
  const two = status === "delivered" || status === "read";
  return (
    <svg width="16" height="11" viewBox="0 0 16 11" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
      <path d={two ? "m1 6 3 3 6-7M6 9l1 1 7-8" : "m3 6 3 3 6-7"} />
    </svg>
  );
}

/** onOpen: shows a photo or video on the whole screen; missing while messages are being picked for deletion. */
function Media({ m, label, dl, openLabel, onOpen }: { m: Msg; label: string; dl: string; openLabel: string; onOpen?: () => void }) {
  if (!m.hasMedia) return null;
  const src = `/api/media/${m.id}`;
  const save = (
    <a href={`${src}?download=1`} download className="text-[11px] text-muted underline hover:text-brand">
      {"⬇"} {dl}
    </a>
  );
  if (m.kind === "image")
    return (
      <span className="mb-1 flex flex-col items-start gap-0.5">
        <button type="button" disabled={!onOpen} onClick={onOpen} aria-label={`${openLabel}: ${label}`} className="block cursor-zoom-in rounded-lg disabled:pointer-events-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={label} className="max-h-72 rounded-lg" />
        </button>
        {save}
      </span>
    );
  if (m.kind === "audio" && m.seconds) return <span className="mb-1 block"><VoicePlayer src={src} seconds={m.seconds} /></span>;
  if (m.kind === "audio")
    return (
      <span className="mb-1 flex flex-col items-start gap-0.5">
        <audio controls src={src} className="w-64 max-w-full" />
        {save}
      </span>
    );
  if (m.kind === "video")
    return (
      <span className="mb-1 flex flex-col items-start gap-0.5">
        <button type="button" disabled={!onOpen} onClick={onOpen} aria-label={`${openLabel}: ${label}`} className="relative block min-h-24 min-w-32 overflow-hidden rounded-lg bg-black/80 disabled:pointer-events-none">
          {/* A moment into the film, or phones show an empty box. */}
          <video muted playsInline preload="metadata" src={`${src}#t=0.1`} className="pointer-events-none max-h-72" />
          <span className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
          </span>
        </button>
        {save}
      </span>
    );
  return (
    <a href={src} target="_blank" className="mb-1 flex items-center gap-2 rounded-lg bg-black/5 p-2 text-[13px] font-semibold">
      <span className="flex h-9 w-8 items-center justify-center rounded bg-red-600 text-[10px] font-bold text-white">PDF</span>
      {label}
    </a>
  );
}

/** Everything known about one message: who, through which number, and each time. */
function Details({ m }: { m: Msg }) {
  const t = useTranslations("inbox.info");
  const dt = useDates();
  const out = m.direction === "out";
  const at = (iso: string | null) => (iso ? <bdi dir="ltr">{dt.at(iso)}</bdi> : null);
  const rows: [string, React.ReactNode][] = out
    ? [
        [t("sentAt"), at(m.at)],
        [t("deliveredAt"), at(m.deliveredAt) ?? (m.status === "delivered" || m.status === "read" ? t("noTime") : m.status === "failed" ? t("failed") : t("notYet"))],
        [t("readAt"), at(m.readAt) ?? (m.status === "read" ? t("noTime") : m.status === "failed" ? t("failed") : t("notYet"))],
      ]
    : [
        [t("to"), m.number.label],
        [t("receivedAt"), at(m.at)],
        [t("readHere"), m.unread ? t("unread") : (at(m.readAt) ?? t("noTime"))],
        ...(m.readAt && (m.readBy || m.readOnPhone) ? [[t("readBy"), m.readBy ?? t("onPhone")] as [string, React.ReactNode]] : []),
      ];
  return (
    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t border-black/5 pt-1 text-[11px] text-muted">
      {rows.map(([k, v]) => (
        <Fragment key={k}>
          <dt>{k}</dt>
          <dd className="font-medium text-foreground">{v}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export function Thread({
  conversationId,
  messages,
  contactName,
  templates,
  team,
  targets,
  channelIds,
  unread,
  numbers,
  numberId,
  can,
}: {
  conversationId: string;
  /** Every channel of this customer's thread: an event on any of them is about this page. */
  channelIds: string[];
  unread: number;
  numbers: SendFrom[];
  /** The number a reply goes from unless another is picked; null: this person may send from none. */
  numberId: string | null;
  messages: Msg[];
  contactName: string;
  templates: { id: string; name: string; text: string; attachment: string | null }[];
  team: { id: string; name: string }[];
  targets: { id: string; name: string; number: string }[];
  can: { write: boolean; notes: boolean; schedule: boolean; attach: boolean; forward: boolean; deleteMessages?: boolean };
}) {
  const t = useTranslations("inbox");
  const dt = useDates();
  const router = useRouter();
  const [replyTo, setReplyTo] = useState<Msg | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [forEveryone, setForEveryone] = useState(false);
  const [delMsg, setDelMsg] = useState<string | null>(null);
  const toggle = (id: string) => setPicked((cur) => {
    const n = new Set(cur ?? []);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const [forwarding, setForwarding] = useState<Msg | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const closeViewer = useCallback(() => setViewing(null), []);
  const [info, setInfo] = useState<string | null>(null);
  const [picks, setPicks] = useState<string | null>(null);
  // The picked number while it is still offered; otherwise the one the server suggests now.
  const from = picks && numbers.some((n) => n.id === picks) ? picks : numberId;
  const sender = numbers.find((n) => n.id === from);
  const manyChannels = new Set(messages.map((m) => m.number.id)).size > 1;
  const reply = (m: Msg) => {
    setReplyTo(m);
    // WhatsApp quotes a message only in the chat it is in.
    if (numbers.some((n) => n.id === m.number.id)) setPicks(m.number.id);
  };
  const end = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  // The keyboard or a longer message box makes the list shorter: someone at the last message stays there.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    let last = true;
    const scrolled = () => { last = el.scrollHeight - el.scrollTop - el.clientHeight < 40; };
    const o = new ResizeObserver(() => { if (last) el.scrollTop = el.scrollHeight; });
    el.addEventListener("scroll", scrolled, { passive: true });
    o.observe(el);
    return () => { el.removeEventListener("scroll", scrolled); o.disconnect(); };
  }, []);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const shown = messages.filter((m) => m.status !== "scheduled");
  const scheduled = messages.filter((m) => m.status === "scheduled");
  const gallery: ViewerItem[] = viewing
    ? shown.filter((m) => m.hasMedia && (m.kind === "image" || m.kind === "video")).map((m) => ({
        id: m.id,
        kind: m.kind as "image",
        src: `/api/media/${m.id}`,
        title: m.direction === "in" ? (m.author ?? contactName) : (m.senderName ?? m.number.label),
        at: dt.at(m.at),
        caption: m.body,
      }))
    : [];

  // Files on their way, until the server's own message takes their place.
  const outbox = useSyncExternalStore(outboxStore.subscribe, outboxStore.get, outboxStore.server);
  const going = outbox.filter((x) => channelIds.includes(x.conversationId) && !byId.has(x.id));
  const settled = outbox.filter((x) => byId.has(x.id) && (x.state === "done" || x.state === "failed")).map((x) => x.id).join(",");
  useEffect(() => { for (const id of settled.split(",").filter(Boolean)) getOutbox().drop(id); }, [settled]);
  const arrived = going.filter((x) => x.state === "done").map((x) => x.id).join(",");
  useEffect(() => { if (arrived) router.refresh(); }, [arrived, router]);

  const newest = messages.length + going.length;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [newest]);
  // Read means seen: only while the page is really in front of the person. The server decides whether it was
  // the responsible employee; a manager looking in changes nothing.
  useEffect(() => {
    if (!unread) return;
    const seen = () => { if (document.visibilityState === "visible") void openedAction(conversationId).catch(() => undefined); };
    seen();
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [unread, conversationId]);
  const channelKey = channelIds.join(",");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ conversationId: string; name: string }>).detail;
      if (!channelKey.split(",").includes(d.conversationId)) return;
      setTyping(d.name);
      clearTimeout(timer);
      timer = setTimeout(() => setTyping(null), 8000);
    };
    window.addEventListener("dtcrm:typing", on);
    return () => {
      window.removeEventListener("dtcrm:typing", on);
      clearTimeout(timer);
    };
  }, [channelKey]);

  const dayOf = (iso: string) => new Date(iso).toDateString();
  return (
    <>
      {viewing && <MediaViewer items={gallery} openId={viewing} onChange={setViewing} onClose={closeViewer} />}
      {/* relative: hidden screen-reader text inside must count toward this box, not the page (it made the page scroll on and on). */}
      <ol ref={list} className="relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 py-5 md:px-7">
        {!shown.length && !going.length && !scheduled.length && <li className="m-auto max-w-xs rounded-xl bg-surface px-4 py-3 text-center text-sm text-muted">{t("first.empty", { name: contactName })}</li>}
        {shown.map((m, i) => {
          const out = m.direction === "out";
          const note = m.kind === "note";
          const quoted = m.replyToId ? byId.get(m.replyToId) : undefined;
          const newDay = i === 0 || dayOf(shown[i - 1].at) !== dayOf(m.at);
          return (
            <Fragment key={m.id}>
              {newDay && (
                <li className="self-center rounded-lg bg-white/80 px-3 py-1 text-xs text-muted">
                  {dt.long(m.at)}
                </li>
              )}
              <li
                className={`group flex items-start gap-2 ${note ? "justify-center" : out ? "flex-row-reverse" : ""} ${picked ? "cursor-pointer rounded-xl px-1 py-0.5" : ""} ${picked?.has(m.id) ? "bg-red-50 ring-1 ring-red-200" : ""}`}
                onClick={picked ? () => toggle(m.id) : undefined}
              >
                {picked && (
                  <input type="checkbox" aria-label={t("pickMessage")} checked={picked.has(m.id)} onChange={() => toggle(m.id)} onClick={(e) => e.stopPropagation()} className="mt-2 h-4 w-4 shrink-0 accent-red-700" />
                )}
                <div
                  className={
                    note
                      ? "max-w-[80%] rounded-xl border border-dashed border-yellow-500 bg-note px-3.5 py-2 text-[13px] text-yellow-900"
                      : `max-w-[75%] rounded-2xl px-3.5 py-2 shadow-[0_1px_1px_rgba(0,0,0,.06)] md:max-w-[62%] ${out ? "rounded-se-sm bg-bubble-out" : "rounded-ss-sm bg-surface"}`
                  }
                >
                  {note && (
                    <div className="mb-0.5 flex items-center gap-1 text-xs font-semibold">
                      <Icon name="note" size={13} />
                      {t("noteBadge")}
                      {m.senderName ? ` · ${m.senderName}` : ""}
                    </div>
                  )}
                  {m.subject && <div className="mb-1 flex items-center gap-1 border-b border-line/60 pb-1 text-xs font-semibold text-muted"><Icon name="mail" size={12} />{m.subject}</div>}
                  {!out && !note && m.author && <div className="mb-0.5 text-xs font-semibold text-sky-700">{m.author}</div>}
                  {m.forwarded && <div className="mb-0.5 flex items-center gap-1 text-[11px] italic text-subtle"><Icon name="forward" size={12} flip />{t("forwarded")}</div>}
                  {quoted && (
                    <div className="mb-1 rounded-lg border-s-4 border-brand bg-black/5 px-2.5 py-1.5 text-xs">
                      <div className="font-semibold text-brand">{quoted.direction === "in" ? contactName : (quoted.senderName ?? "")}</div>
                      <div className="line-clamp-2 text-muted">{quoted.body ?? t(`media.${quoted.kind}` as "media.image")}</div>
                    </div>
                  )}
                  <Media m={m} label={m.body ?? t(`media.${m.kind}` as "media.image")} dl={t("download")} openLabel={t("viewer.open")} onOpen={picked ? undefined : () => setViewing(m.id)} />
                  {m.body && (
                    <p className="whitespace-pre-wrap break-words leading-relaxed">
                      <Wa text={m.body} />
                    </p>
                  )}
                  {note ? (
                    <div className="mt-1 text-end text-[11px] text-subtle">{dt.time(m.at)}</div>
                  ) : (
                    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-subtle">
                      {!out && m.unread && <span className="rounded-full bg-orange-100 px-1.5 font-semibold text-orange-800">{t("info.unread")}</span>}
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setInfo((v) => (v === m.id ? null : m.id)); }}
                        aria-expanded={info === m.id}
                        title={t("info.title")}
                        className="ms-auto flex items-center gap-1 rounded hover:text-brand"
                      >
                        {dt.time(m.at)}
                        {out && <span>{t(["failed", "sending", "sent", "delivered", "read"].includes(m.status) ? (m.status as "read") : "sent")}</span>}
                        {out && <Ticks status={m.status} />}
                        <span className="sr-only">{t("info.title")}</span>
                      </button>
                    </div>
                  )}
                  {out && !note && (
                    <div className="mt-0.5 border-t border-black/5 pt-0.5 text-[11px] text-subtle">
                      {t(m.number.email ? "sentViaMail" : "sentVia", { number: m.number.label, who: m.senderName ?? t(`origin.${m.origin && ["phone", "automation", "campaign", "api", "finance"].includes(m.origin) ? m.origin : "unknown"}` as "origin.phone") })}
                    </div>
                  )}
                  {!out && !note && manyChannels && (
                    <div className="mt-0.5 flex items-center gap-1 border-t border-black/5 pt-0.5 text-[11px] text-subtle">
                      {m.number.email && <Icon name="mail" size={11} />}
                      {t("cameTo", { number: m.number.label })}
                    </div>
                  )}
                  {m.status === "failed" && m.mine && can.write && <Retry id={m.id} />}
                  {info === m.id && <Details m={m} />}
                </div>
                {!picked && can.deleteMessages && (
                  <button onClick={() => setPicked(new Set([m.id]))} aria-label={t("deleteMessages")} title={t("deleteMessages")} className="self-center rounded-lg p-1.5 text-gray-400 opacity-0 transition hover:bg-red-50 hover:text-red-700 group-focus-within:opacity-100 group-hover:opacity-100">
                    <Icon name="trash" size={15} />
                  </button>
                )}
                {!note && can.write && !picked && (
                  <div role="toolbar" aria-label={t("reply")} className="flex gap-0.5 rounded-xl border border-line bg-surface p-0.5 opacity-0 shadow transition group-focus-within:opacity-100 group-hover:opacity-100">
                    <button onClick={() => reply(m)} aria-label={t("reply")} title={t("reply")} className="rounded-lg p-1.5 text-brand hover:bg-brand-soft">
                      <Icon name="reply" size={16} flip />
                    </button>
                    {can.forward && (
                      <button onClick={() => setForwarding(m)} aria-label={t("forward")} title={t("forward")} className="rounded-lg p-1.5 text-muted hover:bg-background">
                        <Icon name="forward" size={16} flip />
                      </button>
                    )}
                  </div>
                )}
              </li>
            </Fragment>
          );
        })}
        {going.map((x) => <Outgoing key={x.id} m={x} />)}
        {scheduled.length > 0 && (
          <li className="mt-2 flex flex-col items-end gap-1.5">
            <span className="flex items-center gap-3 text-xs font-semibold text-muted">
              {t("scheduledList")} ({scheduled.length})
              {scheduled.filter((m) => m.cancellable).length > 1 && <CancelAll conversationId={conversationId} />}
            </span>
            {scheduled.map((m) => (
              <ScheduledChip key={m.id} m={m} conversationId={conversationId} />
            ))}
          </li>
        )}
        <div ref={end} />
      </ol>
      {typing && (
        <div role="status" className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-xs text-amber-900">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          {t("typing", { name: typing })}
        </div>
      )}
      {can.write && !sender && <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">{t("noNumber")}</div>}
      {sender?.down && <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">{t("notLinked", { number: sender.label })}</div>}
      {picked && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-red-200 bg-red-50 px-4 py-3 text-sm">
          <span className="font-semibold text-red-900">{t("pickedCount", { n: picked.size })}</span>
          <label className="flex items-center gap-2 text-red-900">
            <input type="checkbox" checked={forEveryone} onChange={(e) => setForEveryone(e.target.checked)} className="accent-red-700" />
            {t("deleteForEveryone")}
          </label>
          <span className="flex-1" />
          {delMsg && <span role="status" className="text-xs text-red-900">{delMsg}</span>}
          <button type="button" onClick={() => { setPicked(null); setForEveryone(false); }} className="h-9 rounded-[10px] border border-line bg-surface px-3">{t("cancel")}</button>
          {picked.size > 0 && (
            <ConfirmDelete
              title={t("delMsgTitle", { n: picked.size })}
              body={forEveryone ? t("deleteBodyEveryone") : t("delMsgBody")}
              refresh={false}
              action={async (word) => {
                const r = await deleteMessagesAction(conversationId, [...picked], word, forEveryone);
                if (!r.ok) return r;
                setPicked(null);
                setForEveryone(false);
                setDelMsg(r.notRevoked ? t("deletedSome", { n: r.deleted, m: r.notRevoked }) : null);
                router.refresh();
                return { ok: true };
              }}
            />
          )}
        </div>
      )}
      {can.write && !picked && (
        <Composer conversationId={conversationId} numbers={numbers} from={from} setFrom={setPicks} replyTo={replyTo} onClearReply={() => setReplyTo(null)} contactName={contactName} team={team} templates={templates} can={can} />
      )}
      {forwarding && <ForwardDialog msg={forwarding} targets={targets} onClose={() => setForwarding(null)} />}
    </>
  );
}

/** A message that did not go: try it once more from here. */
function Retry({ id }: { id: string }) {
  const t = useTranslations("inbox");
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="mt-1 text-xs text-red-800">
      <button type="button" disabled={pending} onClick={() => start(async () => { const r = await resendAction(id); setErr(r.ok ? null : whyNot(t, r.error)); })} className="h-8 rounded-lg bg-red-700 px-3 font-semibold text-white disabled:opacity-50">
        {t(pending ? "sending" : "outbox.retry")}
      </button>
      {err && <p role="alert" className="mt-1">{err}</p>}
    </div>
  );
}

function CancelAll({ conversationId }: { conversationId: string }) {
  const t = useTranslations("inbox");
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() => { if (window.confirm(t("cancelAllConfirm"))) start(() => void cancelScheduledAction(null, conversationId)); }}
      className="rounded-md border border-red-300 px-2 py-0.5 font-semibold text-red-700 hover:bg-red-50"
    >
      {t("cancelAll")}
    </button>
  );
}

function ScheduledChip({ m, conversationId }: { m: Msg; conversationId: string }) {
  const t = useTranslations("inbox");
  const dt = useDates();
  const [pending, start] = useTransition();
  return (
    <div className="flex max-w-[75%] items-center gap-2 rounded-xl border border-dashed border-brand bg-brand-soft px-3 py-2 text-xs text-brand-dark">
      <Icon name="clock" size={14} />
      <span className="truncate">
        {t("scheduledFor", { time: `${dt.weekday(m.scheduledAt!)} ${dt.at(m.scheduledAt!)}` })}: «{m.body}»
      </span>
      {m.cancellable && (
        <button disabled={pending} onClick={() => start(() => void cancelScheduledAction(m.id, conversationId))} className="shrink-0 font-semibold underline">
          {t("cancelSchedule")}
        </button>
      )}
    </div>
  );
}

function ForwardDialog({ msg, targets, onClose }: { msg: Msg; targets: { id: string; name: string; number: string }[]; onClose: () => void }) {
  const t = useTranslations("inbox");
  const [q, setQ] = useState("");
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const list = targets.filter((x) => x.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 30);
  return (
    <div role="dialog" aria-modal="true" aria-label={t("forward")} className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="flex max-h-[80vh] w-full max-w-md flex-col gap-3 rounded-2xl bg-surface p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold">{t("forward")}</h2>
        <p className="line-clamp-2 rounded-lg bg-line-soft px-3 py-2 text-[13px] text-muted">{msg.body ?? t(`media.${msg.kind}` as "media.image")}</p>
        <p className="text-sm text-muted">{t("pickTarget")}</p>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="h-10 rounded-xl border border-line px-3 outline-none focus:border-brand" />
        {err && <p role="alert" className="text-sm text-danger">{err}</p>}
        <ul className="flex-1 overflow-y-auto">
          {list.map((x) => (
            <li key={x.id}>
              <button
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await forwardAction(msg.id, x.id);
                    if (r.ok) onClose();
                    else setErr(r.error);
                  })
                }
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-start hover:bg-background"
              >
                <span className="font-medium">{x.name}</span>
                <span className="text-xs text-subtle">{x.number}</span>
              </button>
            </li>
          ))}
        </ul>
        <button onClick={onClose} className="self-start rounded-xl border border-line px-4 py-2 text-sm">{t("cancel")}</button>
      </div>
    </div>
  );
}

function Composer({
  conversationId,
  replyTo,
  onClearReply,
  contactName,
  team,
  templates,
  can,
  numbers,
  from,
  setFrom,
}: {
  conversationId: string;
  numbers: SendFrom[];
  from: string | null;
  setFrom: (id: string) => void;
  replyTo: Msg | null;
  onClearReply: () => void;
  contactName: string;
  team: { id: string; name: string }[];
  templates: { id: string; name: string; text: string; attachment: string | null }[];
  can: { notes: boolean; schedule: boolean; attach: boolean };
}) {
  const t = useTranslations("inbox");
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const lastTyping = useRef(0);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [asNote, setNote] = useState(false);
  // Without a number to send from, only an internal note can be written.
  const note = asNote || (!from && can.notes);
  const [recording, setRecording] = useState(false);
  const byMail = !!numbers.find((n) => n.id === from)?.email;
  const [text, setText] = useState("");
  const [showSchedule, setShowSchedule] = useState(false);
  const [when, setWhen] = useState("");
  const [mentions, setMentions] = useState<{ id: string; name: string }[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [tplFile, setTplFile] = useState<{ id: string; name: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [tq, setTq] = useState("");
  const mentionQuery = note ? /@([^\s@]*)$/.exec(text)?.[1] : undefined;
  const suggestions = mentionQuery !== undefined ? team.filter((p) => p.name.includes(mentionQuery)).slice(0, 6) : [];

  useEffect(() => {
    if (replyTo) box.current?.focus();
  }, [replyTo]);

  function wrap(mark: string) {
    const el = box.current;
    if (!el) return;
    const a = el.selectionStart, b = el.selectionEnd;
    const v = text.slice(0, a) + mark + text.slice(a, b) + mark + text.slice(b);
    setText(v);
    requestAnimationFrame(() => el.setSelectionRange(a + 1, b + 1));
  }

  // Grows with the text, up to its largest height; back to its first size once sent.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  function pickMention(p: { id: string; name: string }) {
    setText(text.replace(/@([^\s@]*)$/, `@${p.name} `));
    setMentions((m) => (m.some((x) => x.id === p.id) ? m : [...m, p]));
    box.current?.focus();
  }

  function onType(v: string) {
    setText(v);
    const now = Date.now();
    if (!note && now - lastTyping.current > 4000) {
      lastTyping.current = now;
      void typingAction(conversationId);
    }
  }

  function clear() {
    form.current?.reset();
    setText("");
    setWhen("");
    setShowSchedule(false);
    setMentions([]);
    setFiles([]);
    setTplFile(null);
    onClearReply();
  }
  const later = () => (when ? new Date(when).toISOString() : null);
  const past = () => !!when && new Date(when).getTime() <= Date.now();

  function submit(fd: FormData) {
    setError(null);
    if (files.length && !note) {
      if (past()) return setError(t("err.past"));
      // They show in the chat at once and upload behind it; the box is free for the next message.
      getOutbox().add(conversationId, files.map((file, i) => ({ file, caption: i === 0 ? text.trim() : null })), { replyTo: replyTo?.id, fromNumber: from, scheduleAt: later() });
      return clear();
    }
    if (!note && !tplFile) {
      if (!text.trim()) return;
      if (past()) return setError(t("err.past"));
      getOutbox().addText(conversationId, text.trim(), { replyTo: replyTo?.id, fromNumber: from, scheduleAt: later() });
      return clear();
    }
    // An internal note, or a template with its file.
    fd.set("text", text);
    if (replyTo) fd.set("replyTo", replyTo.id);
    if (note) fd.set("note", "on");
    if (when) fd.set("scheduleAt", later()!);
    fd.set("mentions", mentions.filter((m) => text.includes(`@${m.name}`)).map((m) => m.id).join(","));
    if (from) fd.set("fromNumber", from);
    start(async () => {
      const r = await sendAction(conversationId, fd).catch(() => ({ ok: false, error: undefined, stored: false }));
      if (r.ok || r.stored) clear();
      if (!r.ok) setError(whyNot(t, r.error));
    });
  }

  function sendVoice(file: File, seconds: number) {
    if (past()) return setError(t("err.past"));
    setError(null);
    getOutbox().add(conversationId, [{ file, voice: true, seconds }], { replyTo: replyTo?.id, fromNumber: from, scheduleAt: later() });
    setRecording(false);
    setWhen("");
    setShowSchedule(false);
    onClearReply();
  }

  const canRecord = can.attach && !note && !byMail && !text.trim() && !files.length && !tplFile;

  const iconBtn = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface text-muted hover:bg-background disabled:opacity-50";
  return (
    <form ref={form} action={submit} className={`flex shrink-0 flex-col gap-2 border-t border-line px-3 py-2.5 md:px-4 ${note ? "bg-amber-50" : "bg-[#F9FAFB]"}`}>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {replyTo && (
        <div className="flex items-center gap-2 rounded-xl border-s-4 border-brand bg-surface px-3 py-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-brand">
              {t("replyingTo")} {replyTo.direction === "in" ? contactName : (replyTo.senderName ?? "")}
            </div>
            <div className="truncate text-xs text-muted">{replyTo.body ?? t(`media.${replyTo.kind}` as "media.image")}</div>
          </div>
          <button type="button" onClick={onClearReply} aria-label={t("cancel")} className="rounded-lg p-1.5 text-subtle hover:bg-background">
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1 text-[13px]">
        <span role="group" aria-label="format" className="flex gap-0.5">
          <button type="button" onClick={() => wrap("*")} aria-label={t("bold")} className="h-8 w-8 rounded-lg font-bold hover:bg-background">B</button>
          <button type="button" onClick={() => wrap("_")} aria-label={t("italic")} className="h-8 w-8 rounded-lg italic hover:bg-background">I</button>
          <button type="button" onClick={() => wrap("~")} aria-label={t("strike")} className="h-8 w-8 rounded-lg line-through hover:bg-background">S</button>
        </span>
        {can.notes && (
          <label className={`ms-1 flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 ${note ? "border-yellow-500 bg-note text-yellow-900" : "border-line bg-surface"}`}>
            <input type="checkbox" checked={note} disabled={!from} onChange={(e) => setNote(e.target.checked)} className="sr-only" />
            <Icon name="note" size={14} />
            {t("note")}
          </label>
        )}
        {!note && templates.length > 0 && (
          <span className="relative">
            <button type="button" onClick={() => setPicking((v) => !v)} aria-expanded={picking} className="ms-1 flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1">
              <Icon name="forms" size={14} />
              {t("templates")}
            </button>
            {picking && (
              <div className="absolute bottom-full start-0 z-30 mb-2 flex max-h-80 w-80 flex-col max-sm:fixed max-sm:inset-x-3 max-sm:bottom-32 max-sm:z-40 max-sm:w-auto rounded-xl border border-line bg-surface p-2 shadow-xl">
                <input autoFocus value={tq} onChange={(e) => setTq(e.target.value)} placeholder={t("search")} className="mb-1 h-9 rounded-lg border border-line px-2 text-sm outline-none" />
                <ul className="overflow-y-auto">
                  {templates.filter((x) => (x.name + x.text).toLowerCase().includes(tq.toLowerCase())).map((x) => (
                    <li key={x.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setText(x.text);
                          setTplFile(x.attachment ? { id: x.id, name: x.attachment } : null);
                          setPicking(false);
                          box.current?.focus();
                        }}
                        className="w-full rounded-lg px-2.5 py-2 text-start hover:bg-brand-soft"
                      >
                        <div className="text-sm font-semibold">{x.name}{x.attachment ? " 📎" : ""}</div>
                        <div className="line-clamp-2 text-xs text-gray-500">{x.text}</div>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </span>
        )}
        {note && <span className="text-xs text-subtle">{t("mentionHint")}</span>}
        {!note && numbers.length > 1 && (
          <label className="ms-1 flex items-center gap-1.5 rounded-full border border-line bg-surface ps-3 text-xs text-muted">
            {t("sendFrom")}
            <select value={from ?? ""} onChange={(e) => setFrom(e.target.value)} className="h-7 rounded-full bg-transparent pe-2 text-[13px] font-semibold text-ink outline-none">
              {numbers.map((n) => (
                <option key={n.id} value={n.id}>{n.label}{n.down ? ` (${t("numberOff")})` : ""}</option>
              ))}
            </select>
          </label>
        )}
        {/* On a phone the clock sits here, so the box below has room beside the send button. */}
        {can.schedule && !note && (
          <button type="button" onClick={() => setShowSchedule((v) => !v)} aria-pressed={showSchedule} aria-label={t("schedule")} title={t("schedule")} className={`flex h-8 w-9 items-center justify-center rounded-full border bg-surface sm:hidden ${showSchedule ? "border-brand text-brand" : "border-line text-muted"}`}>
            <Icon name="clock" size={16} />
          </button>
        )}
        {showSchedule && !note && (
          <label className="ms-auto flex items-center gap-2 text-xs">
            {t("scheduleAt")}
            <DateInput time value={when} onChange={setWhen} className="h-8 rounded-lg border border-line px-2" />
          </label>
        )}
      </div>
      {recording && <VoiceRecorder onClose={() => setRecording(false)} onSend={sendVoice} />}
      <div className={`relative items-end gap-2 ${recording ? "hidden" : "flex"}`}>
        {suggestions.length > 0 && (
          <ul role="listbox" aria-label={t("mention")} className="absolute bottom-full start-12 z-20 mb-1 w-56 rounded-xl border border-line bg-surface p-1 shadow-lg">
            {suggestions.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => pickMention(p)} className="w-full rounded-lg px-3 py-1.5 text-start text-sm hover:bg-brand-soft">@{p.name}</button>
              </li>
            ))}
          </ul>
        )}
        {can.attach && !note && (
          <label className={`${iconBtn} cursor-pointer`} title={t("attach")}>
            <Icon name="clip" size={20} />
            <span className="sr-only">{t("attach")}</span>
            <input
              ref={fileInput}
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                const big = picked.find((f) => f.size > MAX_FILE);
                if (big) setError(t("fileTooBig", { name: big.name }));
                setFiles((cur) => [...cur, ...picked.filter((f) => f.size <= MAX_FILE)].slice(0, MAX_FILES));
                e.target.value = "";
              }}
            />
          </label>
        )}
        <label className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-xl border border-line bg-surface px-3 py-1.5 focus-within:border-brand">
          <span className="sr-only">{t("write")}</span>
          {files.length > 0 && (
            <span className="flex flex-wrap gap-1.5 py-0.5">
              {files.map((f, i) => (
                <span key={`${f.name}-${i}`} className="flex max-w-52 items-center gap-1 rounded-full bg-brand-soft py-0.5 pe-1 ps-2.5 text-xs text-brand">
                  <span className="truncate">📎 {f.name}</span>
                  <button type="button" aria-label={`${t("removeAttachment")}: ${f.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))} className="flex h-5 w-5 items-center justify-center rounded-full text-subtle hover:bg-surface hover:text-danger">×</button>
                </span>
              ))}
            </span>
          )}
          {files.length === 0 && tplFile && (
            <span className="flex items-center gap-1 truncate text-xs text-brand">
              📎 {tplFile.name}
              <input type="hidden" name="templateAttachment" value={tplFile.id} />
              <button type="button" aria-label={t("removeAttachment")} onClick={() => setTplFile(null)} className="text-subtle">×</button>
            </span>
          )}
          <textarea
            ref={box}
            name="text"
            rows={2}
            value={text}
            onChange={(e) => onType(e.target.value)}
            placeholder={note ? t("note") : t("write")}
            className="max-h-[min(10lh,calc(var(--vvh,100dvh)*0.35))] min-h-[2lh] w-full min-w-0 resize-none overflow-y-auto bg-transparent leading-relaxed !outline-none md:min-h-[3lh]"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && suggestions.length === 0) {
                e.preventDefault();
                form.current?.requestSubmit();
              }
            }}
          />
        </label>
        {can.schedule && !note && (
          <button type="button" onClick={() => setShowSchedule((v) => !v)} aria-pressed={showSchedule} aria-label={t("schedule")} title={t("schedule")} className={`${iconBtn} max-sm:hidden ${showSchedule ? "border-brand text-brand" : ""}`}>
            <Icon name="clock" size={20} />
          </button>
        )}
        {/* The send button is always there, dimmed until there is something to send. */}
        {canRecord && (
          <button type="button" onClick={() => { setError(null); setRecording(true); }} aria-label={t("voice.record")} title={t("voice.record")} className={iconBtn}>
            <Icon name="mic" size={20} />
          </button>
        )}
        <button disabled={pending || (!note && !from) || (!text.trim() && !files.length && !tplFile)} aria-label={when ? t("schedule") : t("send")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-ink disabled:opacity-50">
          {when ? <Icon name="clock" size={20} /> : <Icon name="send" size={20} flip />}
        </button>
      </div>
    </form>
  );
}
