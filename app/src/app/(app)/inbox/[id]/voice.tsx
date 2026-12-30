"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";

export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
const LONGEST = 10 * 60;

/** Plays a voice note, with the length we recorded (a browser recording does not carry its own). */
export function VoicePlayer({ src, seconds }: { src: string; seconds: number }) {
  const t = useTranslations("inbox.voice");
  const el = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [broken, setBroken] = useState(false);
  return (
    <span className="flex w-60 max-w-full items-center gap-2.5" dir="ltr">
      <audio
        ref={el}
        src={src}
        preload="metadata"
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onEnded={() => { setOn(false); setAt(0); }}
        onError={() => setBroken(true)}
      />
      <button
        type="button"
        aria-label={on ? t("pause") : t("play")}
        onClick={() => { const a = el.current; if (a) void (a.paused ? a.play().catch(() => setBroken(true)) : a.pause()); }}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-brand-ink"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={on ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M8 5v14l11-7z"} /></svg>
      </button>
      {broken ? (
        <span dir="auto" className="text-xs text-danger">{t("cannotPlay")}</span>
      ) : (
        <>
          <input
            type="range"
            min={0}
            max={Math.max(seconds, 1)}
            step={0.1}
            value={Math.min(at, seconds)}
            aria-label={t("position")}
            onChange={(e) => { if (el.current) { el.current.currentTime = Number(e.target.value); setAt(Number(e.target.value)); } }}
            className="h-1 min-w-0 flex-1 accent-[var(--brand)]"
          />
          <span className="shrink-0 text-xs tabular-nums text-muted">{clock(on || at ? at : seconds)}</span>
        </>
      )}
    </span>
  );
}

/** What this browser can record; the first it supports. The number's WhatsApp gets OGG/Opus whatever it is. */
const TYPES = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4", "audio/webm"];

/**
 * The recording bar that takes the composer's place: recording (time, cancel, finish), then listening before
 * sending (delete, play, send). It starts as soon as it is shown; leaving it turns the microphone off.
 */
export function VoiceRecorder({ onClose, onSend, sending }: { onClose: () => void; onSend: (file: File, seconds: number) => void; sending: boolean }) {
  const t = useTranslations("inbox.voice");
  const [phase, setPhase] = useState<"asking" | "recording" | "ready" | "error">("asking");
  const [error, setError] = useState<"denied" | "missing" | "failed">("failed");
  const [sec, setSec] = useState(0);
  const [clip, setClip] = useState<{ file: File; url: string; seconds: number } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    let gone = false;
    let stream: MediaStream | null = null;
    let tick: ReturnType<typeof setInterval> | undefined;
    let url: string | null = null;
    const off = () => stream?.getTracks().forEach((x) => x.stop());
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") throw new DOMException("", "NotFoundError");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (gone) return off();
      const mimeType = TYPES.find((x) => MediaRecorder.isTypeSupported(x));
      const r = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      rec.current = r;
      const parts: Blob[] = [];
      const began = performance.now();
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      r.onstop = () => {
        clearInterval(tick);
        off();
        if (gone) return;
        const type = (r.mimeType || mimeType || "audio/webm").split(";")[0];
        const blob = new Blob(parts, { type });
        if (!blob.size) { setError("failed"); setPhase("error"); return; }
        url = URL.createObjectURL(blob);
        const ext = type.endsWith("mp4") ? "m4a" : type.endsWith("ogg") ? "ogg" : "webm";
        setClip({ file: new File([blob], `voice.${ext}`, { type }), url, seconds: Math.max(1, Math.round((performance.now() - began) / 1000)) });
        setPhase("ready");
      };
      r.start(1000);
      setPhase("recording");
      tick = setInterval(() => {
        const s = (performance.now() - began) / 1000;
        setSec(s);
        if (s >= LONGEST && r.state === "recording") r.stop();
      }, 250);
    })().catch((e: unknown) => {
      off();
      if (gone) return;
      const name = e instanceof DOMException ? e.name : "";
      setError(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" ? "missing" : "failed");
      setPhase("error");
    });
    return () => {
      gone = true;
      clearInterval(tick);
      if (rec.current?.state === "recording") rec.current.stop();
      off();
      if (url) URL.revokeObjectURL(url);
    };
  }, []);

  const round = "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface disabled:opacity-50";
  return (
    <div className="flex min-h-11 items-center gap-2">
      <button type="button" disabled={sending} onClick={onClose} aria-label={t("cancel")} title={t("cancel")} className={`${round} text-red-700 hover:bg-red-50`}>
        <Icon name="trash" size={20} />
      </button>
      <div className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl border border-line bg-surface px-3" role="status">
        {phase === "asking" && <span className="text-sm text-muted">{t("asking")}</span>}
        {phase === "error" && <span className="py-1.5 text-sm text-danger">{t(error)}</span>}
        {phase === "recording" && (
          <>
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-red-600 motion-safe:animate-pulse" />
            <span className="text-sm">{t("recording")}</span>
            <span dir="ltr" className="ms-auto text-sm font-semibold tabular-nums">{clock(sec)}</span>
          </>
        )}
        {phase === "ready" && clip && <VoicePlayer src={clip.url} seconds={clip.seconds} />}
      </div>
      {phase === "recording" && (
        <button type="button" onClick={() => rec.current?.stop()} aria-label={t("finish")} title={t("finish")} className={`${round} text-brand`}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>
        </button>
      )}
      {phase === "ready" && clip && (
        <button type="button" disabled={sending} onClick={() => onSend(clip.file, clip.seconds)} aria-label={t("send")} title={t("send")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-ink disabled:opacity-50">
          <Icon name="send" size={20} flip />
        </button>
      )}
    </div>
  );
}
