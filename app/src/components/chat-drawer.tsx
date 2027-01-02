"use client";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";

/** A conversation in a panel at the side of the same page. Esc or × closes it; ↗ opens the full inbox. */
export function ChatDrawer({ title, src, full, onClose }: { title: string; src: string; full: string; onClose: () => void }) {
  const t = useTranslations("inbox");
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-x-0 top-[var(--vvt,0px)] z-[70] flex h-[var(--vvh,100dvh)] justify-end" onClick={() => onClose()}>
      <div className="absolute inset-0 bg-black/20" aria-hidden />
      <aside
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={`relative flex h-full w-full flex-col border-s border-line bg-surface shadow-2xl ${wide ? "sm:w-[min(900px,92vw)]" : "sm:w-[460px]"}`}
      >
        <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-2">
          <span className="flex-1 truncate px-2 text-sm font-semibold">{title}</span>
          <button type="button" onClick={() => setWide(!wide)} aria-label={t(wide ? "drawerNarrow" : "drawerWide")} title={t(wide ? "drawerNarrow" : "drawerWide")} className="hidden rounded-lg p-2 text-muted hover:bg-background sm:block">
            <Icon name="assign" size={16} />
          </button>
          <a href={full} aria-label={t("openInInbox")} title={t("openInInbox")} className="rounded-lg p-2 text-muted hover:bg-background">
            <Icon name="forward" size={16} />
          </a>
          <button type="button" onClick={() => onClose()} aria-label={t("close")} title={t("close")} className="rounded-lg p-2 text-muted hover:bg-background">
            <Icon name="close" size={16} />
          </button>
        </div>
        <iframe title={title} src={src} allow="fullscreen" className="min-h-0 w-full flex-1 border-0" />
      </aside>
    </div>,
    document.body,
  );
}

/** The chat button of a card or customer page: opens the customer's conversation beside the page (like GoHighLevel). */
export function ChatDrawerButton({ contactId, title, className, children, ariaLabel }: { contactId: string; title: string; className: string; children: ReactNode; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        draggable={false}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
        title={title}
        aria-label={ariaLabel ?? title}
        aria-haspopup="dialog"
        className={className}
      >
        {children}
      </button>
      {open && <ChatDrawer title={title} src={`/inbox/start/${contactId}?embed=1`} full={`/inbox/start/${contactId}`} onClose={() => setOpen(false)} />}
    </>
  );
}
