"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { respondAction } from "./actions";

export function PrintButton() {
  const t = useTranslations("finance");
  return <button type="button" onClick={() => window.print()} className="h-10 rounded-[10px] border border-gray-300 bg-white px-4 text-sm">{t("pub_print")}</button>;
}

/** A finger or mouse signature pad; gives a PNG data URL, or null while empty. */
function SignaturePad({ onChange, label, clear }: { onChange: (v: string | null) => void; label: string; clear: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const drawn = useRef(false);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) * e.currentTarget.width) / r.width, ((e.clientY - r.top) * e.currentTarget.height) / r.height] as const;
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget.getContext("2d");
    if (!c) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const [x, y] = pos(e);
    c.lineWidth = 3;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.strokeStyle = "#111827";
    c.beginPath();
    c.moveTo(x, y);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const c = e.currentTarget.getContext("2d");
    if (!c) return;
    const [x, y] = pos(e);
    c.lineTo(x, y);
    c.stroke();
    drawn.current = true;
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (drawn.current && ref.current) onChange(ref.current.toDataURL("image/png"));
  };
  const reset = () => {
    const el = ref.current;
    el?.getContext("2d")?.clearRect(0, 0, el.width, el.height);
    drawn.current = false;
    onChange(null);
  };
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex items-center justify-between">
        <span>{label}</span>
        <button type="button" onClick={reset} className="text-xs text-gray-600 underline">{clear}</button>
      </div>
      <canvas
        ref={ref}
        width={600}
        height={200}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        className="h-40 w-full touch-none rounded-[10px] border border-gray-300 bg-white"
        aria-label={label}
      />
    </div>
  );
}

/**
 * The customer's answer: accept or decline a quote, or confirm a delivery was received.
 * By drawn signature or by the link button, as the company allows (rule).
 */
export function Respond({ token, defaultName, rule, kind }: { token: string; defaultName: string; rule: "any" | "signature" | "link"; kind: "quote" | "delivery" }) {
  const t = useTranslations("finance");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<null | "accept" | "reject">(null);
  const [name, setName] = useState(defaultName);
  const [reason, setReason] = useState("");
  const [sign, setSign] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = (accept: boolean, withSign: boolean) =>
    start(async () => {
      const r = await respondAction(token, accept, name, reason, withSign ? sign : null);
      if (!r.ok) return setErr(r.error === "expired" ? t("pub_expired") : r.error);
      router.refresh();
    });
  const field = "h-11 w-full rounded-[10px] border border-gray-300 px-3 outline-none focus:border-teal-600";
  const acceptLabel = kind === "delivery" ? t("pub_confirmReceipt") : t("pub_accept");
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border border-gray-200 bg-white p-4 print:hidden">
      {!mode && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setMode("accept")} className="h-11 flex-1 rounded-[10px] bg-teal-700 px-5 font-semibold text-white">{acceptLabel}</button>
          {kind === "quote" && <button type="button" onClick={() => setMode("reject")} className="h-11 rounded-[10px] border border-gray-300 px-5">{t("pub_reject")}</button>}
        </div>
      )}
      {mode === "accept" && (
        <>
          <label className="flex flex-col gap-1 text-sm">
            {t("pub_name")}
            <input value={name} onChange={(e) => setName(e.target.value)} className={field} />
          </label>
          {rule !== "link" && <SignaturePad onChange={setSign} label={rule === "signature" ? t("pub_signRequired") : t("pub_signOptional")} clear={t("pub_signClear")} />}
          <div className="flex flex-wrap gap-2">
            {rule !== "link" && (
              <button type="button" disabled={pending || !name.trim() || !sign} onClick={() => go(true, true)} className="h-11 flex-1 rounded-[10px] bg-teal-700 px-4 font-semibold text-white disabled:opacity-60">
                {t("pub_acceptSigned")}
              </button>
            )}
            {rule !== "signature" && (
              <button type="button" disabled={pending || !name.trim()} onClick={() => go(true, false)} className={`h-11 flex-1 rounded-[10px] px-4 font-semibold disabled:opacity-60 ${rule === "link" ? "bg-teal-700 text-white" : "border border-teal-700 text-teal-800"}`}>
                {rule === "link" ? acceptLabel : t("pub_acceptNoSign")}
              </button>
            )}
            <button type="button" onClick={() => setMode(null)} className="h-11 rounded-[10px] border border-gray-300 px-4">{t("act_cancel")}</button>
          </div>
          <p className="text-xs text-gray-500">{t("pub_methodNote")}</p>
        </>
      )}
      {mode === "reject" && (
        <>
          <label className="flex flex-col gap-1 text-sm">
            {t("pub_reason")}
            <input value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
          </label>
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={() => go(false, false)} className="h-11 flex-1 rounded-[10px] bg-gray-800 font-semibold text-white disabled:opacity-60">{t("pub_reject")}</button>
            <button type="button" onClick={() => setMode(null)} className="h-11 rounded-[10px] border border-gray-300 px-4">{t("act_cancel")}</button>
          </div>
        </>
      )}
      {err && <p role="alert" className="text-sm text-red-700">{err}</p>}
    </div>
  );
}
