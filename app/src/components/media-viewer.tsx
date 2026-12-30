"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { clampView, FIT, MAX_ZOOM, zoomAt, type View } from "@/lib/zoom";

export type ViewerItem = { id: string; kind: "image" | "video"; src: string; title: string; at: string; caption: string | null };

const btn = "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/25 disabled:opacity-30";

// Dark enough to be seen on a white photo.
const arrow = "absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/65 text-white ring-1 ring-white/30 hover:bg-black/85 disabled:hidden";

/** A chat's photos and videos on the whole screen: zoom, move between them, download, close. */
export function MediaViewer({ items, openId, onChange, onClose }: { items: ViewerItem[]; openId: string; onChange: (id: string) => void; onClose: () => void }) {
  const t = useTranslations("inbox.viewer");
  const dialog = useRef<HTMLDialogElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const i = items.findIndex((x) => x.id === openId);
  const item = items[i];
  const go = (step: number) => {
    const next = items[i + step];
    if (next) onChange(next.id);
  };
  const rtl = () => getComputedStyle(dialog.current!).direction === "rtl";

  useEffect(() => {
    const d = dialog.current;
    const back = document.activeElement as HTMLElement | null;
    d?.showModal();
    // Inside the side drawer the page is only as wide as the drawer, so the real screen is asked for (phones may refuse).
    // Esc there leaves the full screen without telling the dialog, so leaving it closes the viewer.
    let mine = false;
    if (window.self !== window.top) void root.current?.requestFullscreen?.().then(() => { mine = true; }, () => undefined);
    const left = () => { if (mine && !document.fullscreenElement) onClose(); };
    document.addEventListener("fullscreenchange", left);
    return () => {
      document.removeEventListener("fullscreenchange", left);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      d?.close();
      back?.focus({ preventScroll: true });
    };
  }, [onClose]);
  // The message was deleted meanwhile.
  const gone = !item;
  useEffect(() => { if (gone) onClose(); }, [gone, onClose]);
  // The neighbours are fetched ahead, so moving on does not wait.
  const ahead = [items[i - 1], items[i + 1]].filter((x) => x?.kind === "image").map((x) => x.src).join("\n");
  useEffect(() => { for (const src of ahead.split("\n").filter(Boolean)) new Image().src = src; }, [ahead]);

  if (!item) return null;
  return (
    <dialog
      ref={dialog}
      aria-label={item.title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onKeyDown={(e) => {
        // The arrows seek inside a video that has the focus.
        if ((e.target as HTMLElement).tagName === "VIDEO") return;
        if (e.key === "ArrowLeft") go(rtl() ? 1 : -1);
        else if (e.key === "ArrowRight") go(rtl() ? -1 : 1);
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-transparent p-0"
    >
      <div ref={root} className="flex h-full w-full flex-col bg-black text-white">
        <Stage key={item.id} item={item} count={t("count", { n: i + 1, total: items.length })} onClose={onClose} onSwipe={(dx) => go((dx > 0) === rtl() ? 1 : -1)}>
          {items.length > 1 && (
            <>
              <button type="button" onClick={() => go(-1)} disabled={i === 0} aria-label={t("prev")} title={t("prev")} className={`${arrow} start-3`}>
                <Icon name="chevron" size={24} className="rotate-90 rtl:-rotate-90" />
              </button>
              <button type="button" onClick={() => go(1)} disabled={i === items.length - 1} aria-label={t("next")} title={t("next")} className={`${arrow} end-3`}>
                <Icon name="chevron" size={24} className="-rotate-90 rtl:rotate-90" />
              </button>
            </>
          )}
        </Stage>
      </div>
    </dialog>
  );
}

/** One photo or video. A new one starts fitted to the screen (the key above remounts it). */
function Stage({ item, count, onClose, onSwipe, children }: { item: ViewerItem; count: string; onClose: () => void; onSwipe: (dx: number) => void; children: React.ReactNode }) {
  const t = useTranslations("inbox.viewer");
  const stage = useRef<HTMLDivElement>(null);
  const pic = useRef<HTMLImageElement>(null);
  const [view, setView] = useState<View>(FIT);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [held, setHeld] = useState(false);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const from = useRef({ x: 0, y: 0, moved: false, many: false });
  const tap = useRef({ at: 0, x: 0, y: 0 });
  const photo = item.kind === "image";

  const sizes = () => [{ w: pic.current?.offsetWidth ?? 0, h: pic.current?.offsetHeight ?? 0 }, { w: stage.current!.clientWidth, h: stage.current!.clientHeight }] as const;
  const centred = (x: number, y: number) => {
    const r = stage.current!.getBoundingClientRect();
    return [x - r.left - r.width / 2, y - r.top - r.height / 2] as const;
  };
  const zoom = (by: number, x = 0, y = 0) => {
    const [p, s] = sizes();
    setView((v) => zoomAt(v, v.s * by, x, y, p, s));
  };

  // React listens to the wheel passively, which cannot stop the browser's own zoom.
  useEffect(() => {
    const el = stage.current;
    if (!el || !photo) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const p = { w: pic.current?.offsetWidth ?? 0, h: pic.current?.offsetHeight ?? 0 };
      setView((v) => zoomAt(v, v.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, p, { w: r.width, h: r.height }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [photo]);

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, video")) return;
    if (!fingers.current.size) from.current = { x: e.clientX, y: e.clientY, moved: false, many: false };
    else from.current.many = true;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.current?.setPointerCapture(e.pointerId);
    setHeld(true);
  };
  const move = (e: React.PointerEvent) => {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    const now = { x: e.clientX, y: e.clientY };
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, now);
    if (Math.hypot(now.x - from.current.x, now.y - from.current.y) > 8) from.current.moved = true;
    if (!photo) return;
    const [p, s] = sizes();
    if (other) {
      const gap = (a: { x: number; y: number }) => Math.max(1, Math.hypot(a.x - other.x, a.y - other.y));
      const [cx, cy] = centred((now.x + other.x) / 2, (now.y + other.y) / 2);
      setView((v) => zoomAt(v, (v.s * gap(now)) / gap(was), cx, cy, p, s));
    } else setView((v) => (v.s > 1 ? clampView({ ...v, x: v.x + now.x - was.x, y: v.y + now.y - was.y }, p, s) : v));
  };
  const up = (e: React.PointerEvent) => {
    if (!fingers.current.delete(e.pointerId)) return;
    if (fingers.current.size) return;
    setHeld(false);
    if (e.type === "pointercancel" || from.current.many) return;
    const dx = e.clientX - from.current.x, dy = e.clientY - from.current.y;
    if (from.current.moved) {
      if (view.s === 1 && e.pointerType !== "mouse" && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx);
      return;
    }
    // A press beside the photo closes; two quick ones on it zoom in, or back out.
    const r = pic.current?.getBoundingClientRect();
    const onPic = !!r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!onPic) return onClose();
    const twice = e.timeStamp - tap.current.at < 350 && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) < 30;
    tap.current = { at: twice ? 0 : e.timeStamp, x: e.clientX, y: e.clientY };
    if (twice) {
      if (view.s > 1) setView(FIT);
      else zoom(2.5, ...centred(e.clientX, e.clientY));
    }
  };

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2">
        <button type="button" autoFocus onClick={onClose} aria-label={t("close")} title={t("close")} className={btn}><Icon name="close" size={22} /></button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{item.title}</div>
          <div className="truncate text-xs text-white/70"><bdi dir="ltr">{item.at}</bdi> <span className="ms-1.5">{count}</span></div>
        </div>
        {photo && (
          <>
            <button type="button" onClick={() => zoom(1 / 1.5)} disabled={view.s <= 1} aria-label={t("zoomOut")} title={t("zoomOut")} className={btn}><Icon name="minus" size={22} /></button>
            <button type="button" onClick={() => setView(FIT)} disabled={view.s <= 1} aria-label={t("fit")} title={t("fit")} dir="ltr" className="hidden h-11 w-14 rounded-full bg-white/10 text-sm tabular-nums hover:bg-white/25 disabled:opacity-60 sm:block">{Math.round(view.s * 100)}%</button>
            <button type="button" onClick={() => zoom(1.5)} disabled={state !== "ready" || view.s >= MAX_ZOOM} aria-label={t("zoomIn")} title={t("zoomIn")} className={btn}><Icon name="plus" size={22} /></button>
          </>
        )}
        <a href={`${item.src}?download=1`} download aria-label={t("download")} title={t("download")} className={btn}><Icon name="download" size={22} /></a>
      </div>
      <div
        ref={stage}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className={`relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden ${view.s > 1 ? (held ? "cursor-grabbing" : "cursor-grab") : ""}`}
      >
        {state === "loading" && <span role="status" className="absolute text-sm text-white/70">{t("loading")}</span>}
        {state === "failed" ? (
          <p role="alert" className="max-w-xs px-6 text-center text-sm">{t("failed")}</p>
        ) : photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            ref={pic}
            src={item.src}
            alt={item.caption ?? item.title}
            draggable={false}
            onLoad={() => setState("ready")}
            onError={() => setState("failed")}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, transition: held ? "none" : "transform .12s ease-out" }}
            className="max-h-full max-w-full object-contain motion-reduce:!transition-none"
          />
        ) : (
          <video src={item.src} controls autoPlay playsInline onLoadedMetadata={() => setState("ready")} onError={() => setState("failed")} className="max-h-full max-w-full" />
        )}
        {children}
      </div>
      {item.caption && <p dir="auto" className="max-h-24 shrink-0 overflow-y-auto whitespace-pre-wrap break-words px-4 py-3 text-center text-sm">{item.caption}</p>}
    </>
  );
}
