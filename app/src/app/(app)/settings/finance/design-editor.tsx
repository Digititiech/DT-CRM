"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { Design } from "@/lib/finance/design";
import { removeStampAction, saveDesignAction, uploadStampAction } from "../../finance/actions";

const LAYOUTS = ["classic", "modern", "minimal", "formal"] as const;
const FONTS = ["plex", "cairo", "tajawal", "naskh"] as const;
const SWATCHES = ["#0f766e", "#1d4ed8", "#111827", "#7c2d12", "#9d174d", "#b45309", "#166534", "#6d28d9"];
const KINDS = ["invoice", "quote", "delivery", "receipt"] as const;
const PAGE = 880;
const TOGGLES = ["showLogo", "showStamp", "showSignatures", "showLineNumbers", "showBank", "englishTitle"] as const;

/** A small drawing of each layout, so the choice is made by eye. */
function Thumb({ layout, accent }: { layout: (typeof LAYOUTS)[number]; accent: string }) {
  const bar = (w: string, c = "#d1d5db") => <div style={{ width: w, background: c }} className="h-1.5 rounded" />;
  return (
    <div className={`flex h-28 flex-col gap-1.5 bg-white p-2.5 ${layout === "formal" ? "border-[3px] border-double" : "rounded-md border border-gray-200"}`} style={layout === "formal" ? { borderColor: accent } : undefined}>
      {layout === "modern" ? (
        <div className="flex h-7 items-center justify-between rounded px-2" style={{ background: accent }}>
          <div className="h-1.5 w-8 rounded bg-white/80" />
          <div className="h-2 w-6 rounded bg-white" />
        </div>
      ) : layout === "formal" ? (
        <div className="flex flex-col items-center gap-1 border-b-2 pb-1.5" style={{ borderColor: accent }}>
          <div className="h-3 w-3 rounded-full" style={{ background: accent }} />
          {bar("40%", accent)}
        </div>
      ) : (
        <div className={`flex items-center justify-between pb-1.5 ${layout === "classic" ? "border-b-2" : "border-b"}`} style={{ borderColor: layout === "classic" ? accent : "#e5e7eb" }}>
          {bar("35%")}
          {bar("22%", layout === "minimal" ? accent : "#111827")}
        </div>
      )}
      <div className="h-2.5 rounded" style={{ background: layout === "classic" ? "#f3f4f6" : layout === "minimal" ? "transparent" : `${accent}22` }} />
      {bar("90%")}
      {bar("80%")}
      {bar("85%")}
      <div className="mt-auto self-end">{bar("2.5rem", layout === "modern" ? accent : "#111827")}</div>
    </div>
  );
}

/**
 * Settings → Finance: choose a ready layout and make it the company's own (colour, font, what
 * shows, footer, stamp). The preview on the side shows a sample document as it will look.
 */
export function DesignEditor({ initial, hasLogo }: { initial: Design; hasLogo: boolean }) {
  const t = useTranslations("finance");
  const router = useRouter();
  const [d, setD] = useState<Design>(initial);
  const [kind, setKind] = useState<(typeof KINDS)[number]>("invoice");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [src, setSrc] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  // The sample page is drawn at full width and scaled down to fit the column.
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e.contentRect.width > 0 && setScale(Math.min(1, e.contentRect.width / PAGE)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const set = <K extends keyof Design>(k: K, v: Design[K]) => setD((x) => ({ ...x, [k]: v }));

  const query = useMemo(() => {
    const p = new URLSearchParams({ kind, layout: d.layout, accent: d.accent.slice(1), font: d.font, footer: d.footer, stamp: d.stamp ? d.stamp.slice(-16) : "none" });
    for (const k of TOGGLES) p.set(k, d[k] ? "1" : "0");
    return `/finance-preview?${p}`;
  }, [d, kind]);
  // A short pause after typing before the preview reloads.
  useEffect(() => {
    const h = setTimeout(() => setSrc(query), 350);
    return () => clearTimeout(h);
  }, [query]);

  const save = () =>
    start(async () => {
      const r = await saveDesignAction(d);
      setMsg(r.ok ? { ok: true, text: t("ds_saved") } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  const upload = (f: File) =>
    start(async () => {
      const fd = new FormData();
      fd.set("stamp", f);
      const r = await uploadStampAction(fd);
      if (fileRef.current) fileRef.current.value = ""; // the same file can be picked again
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      set("stamp", r.data!.path);
      setMsg({ ok: true, text: t("ds_stampSaved") });
      router.refresh();
    });
  const removeStamp = () =>
    start(async () => {
      const r = await removeStampAction();
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      set("stamp", "");
      setMsg({ ok: true, text: t("ds_stampRemoved") });
      router.refresh();
    });

  const field = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";
  return (
    <section id="design" className="flex scroll-mt-20 flex-col gap-4 rounded-[14px] border border-line bg-surface p-5">
      <div>
        <h2 className="font-semibold">{t("ds_title")}</h2>
        <p className="text-sm text-muted">{t("ds_help")}</p>
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">{t("ds_layout")}</legend>
            <div className="grid grid-cols-2 gap-3">
              {LAYOUTS.map((l) => (
                <label key={l} className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border-2 p-2 ${d.layout === l ? "border-brand" : "border-transparent hover:border-line"}`}>
                  <input type="radio" name="layout" value={l} checked={d.layout === l} onChange={() => set("layout", l)} className="sr-only" />
                  <Thumb layout={l} accent={d.accent} />
                  <span className="text-sm font-medium">{t(`ds_l_${l}`)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-semibold">{t("ds_accent")}</legend>
            <div className="flex flex-wrap items-center gap-2">
              {SWATCHES.map((c) => (
                <button key={c} type="button" aria-label={c} aria-pressed={d.accent === c} onClick={() => set("accent", c)} style={{ background: c }} className={`h-8 w-8 rounded-full ring-offset-2 ${d.accent === c ? "ring-2 ring-ink" : ""}`} />
              ))}
              <label className="flex items-center gap-2 text-sm">
                <input type="color" value={d.accent} onChange={(e) => set("accent", e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-line" aria-label={t("ds_custom")} />
                {t("ds_custom")}
              </label>
            </div>
          </fieldset>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">{t("ds_font")}</span>
            <select value={d.font} onChange={(e) => set("font", e.target.value as Design["font"])} className={field}>
              {FONTS.map((f) => <option key={f} value={f}>{t(`ds_f_${f}`)}</option>)}
            </select>
          </label>

          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-1 text-sm font-semibold">{t("ds_show")}</legend>
            {TOGGLES.map((k) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={d[k]} onChange={(e) => set(k, e.target.checked)} className="h-4 w-4" />
                {t(`ds_${k}`)}
              </label>
            ))}
          </fieldset>
          {!hasLogo && <p className="text-xs text-subtle">{t("ds_noLogo")}</p>}

          <div className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">{t("ds_stamp")}</span>
            <span className="text-xs text-subtle">{t("ds_stampHelp")}</span>
            <div className="flex flex-wrap items-center gap-2">
              {d.stamp && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/finance/asset/stamp?v=${encodeURIComponent(d.stamp.slice(-16))}`} alt={t("ds_stamp")} className="h-12 w-auto rounded border border-line bg-white object-contain p-1" />
              )}
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
              <button type="button" disabled={pending} onClick={() => fileRef.current?.click()} className="h-9 rounded-[10px] border border-line px-3 text-sm">{d.stamp ? t("ds_stampChange") : t("ds_stampUpload")}</button>
              {d.stamp && <button type="button" disabled={pending} onClick={removeStamp} className="h-9 rounded-[10px] px-3 text-sm text-red-700">{t("ds_stampRemove")}</button>}
            </div>
          </div>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">{t("ds_footer")}</span>
            <textarea rows={2} maxLength={400} value={d.footer} onChange={(e) => set("footer", e.target.value)} placeholder={t("ds_footerHint")} className="rounded-[10px] border border-line px-3 py-2 outline-none focus:border-brand" />
          </label>

          <div className="flex items-center gap-3">
            <button type="button" disabled={pending} onClick={save} className="h-10 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink disabled:opacity-60">{t("ds_save")}</button>
            {msg && <span role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</span>}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-2">
          <div role="tablist" aria-label={t("ds_preview")} className="flex flex-wrap gap-1.5">
            {KINDS.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`rounded-full border px-3 py-1 text-sm ${kind === k ? "border-brand bg-brand-soft font-semibold text-brand" : "border-line text-gray-700"}`}>
                {t(`ds_k_${k}`)}
              </button>
            ))}
          </div>
          <div ref={boxRef} className="h-[960px] w-full overflow-hidden rounded-xl border border-line bg-gray-100">
            {src && (
              <iframe
                key={kind}
                title={t("ds_preview")}
                src={src}
                style={{ width: PAGE, height: 960 / scale, transform: `scale(${scale})`, transformOrigin: "top right" }}
                className="block"
              />
            )}
          </div>
          <p className="text-xs text-subtle">{t("ds_previewNote")}</p>
        </div>
      </div>
    </section>
  );
}
