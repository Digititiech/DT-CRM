"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Small chart kit for the reports (no library): columns and lines over time,
 * with a hover tooltip, thin marks, a recessive grid and one axis. Colors are
 * the validated reference palette (blue, orange, aqua); time runs right-to-left
 * in Arabic, like the text.
 */
export const SERIES = ["#257de0", "#f47230", "#00b894"] as const;
export const STATUS = { won: "#0aac23", lost: "#dc3c3d", abandoned: "#f18a59", open: "#257de0" } as const;

const H = 220, PAD = { top: 12, bottom: 28, side: 56 };

/** The chart's real width in pixels, so text and marks are drawn at true size. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
const fmtN = (n: number, locale: string) => new Intl.NumberFormat(locale === "en" ? "en" : "ar-AE").format(n);

type Point = { d: string; n: number };

/** Label of a bucket: day "26/12", week "w 21/12", month "12/2026". */
function bucketLabel(d: string, unit: "day" | "week" | "month") {
  const [y, m, dd] = d.split("-");
  return unit === "month" ? `${m}/${y}` : `${dd}/${m}`;
}

function Frame({ W, max, locale, rtl, children, xLabels }: { W: number; max: number; locale: string; rtl: boolean; children: React.ReactNode; xLabels: { x: number; text: string }[] }) {
  const ticks = [0, 0.5, 1].map((f) => f * max);
  const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / max);
  return (
    <>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={PAD.side} x2={W - PAD.side} y1={y(v)} y2={y(v)} stroke="#e5e7eb" strokeWidth={1} strokeDasharray={v ? "3 3" : undefined} />
          <text x={rtl ? W - 4 : 4} y={y(v) + 4} textAnchor={rtl ? "end" : "start"} fontSize={11} fill="#6b7280">{fmtN(Math.round(v), locale)}</text>
        </g>
      ))}
      {xLabels.map((l, i) => (
        <text key={i} x={l.x} y={H - 8} textAnchor="middle" fontSize={11} fill="#6b7280">{l.text}</text>
      ))}
      {children}
    </>
  );
}

function Tip({ W, x, y, lines, title }: { W: number; x: number; y: number; title: string; lines: { color: string; label: string; value: string }[] }) {
  const left = x > W / 2;
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 min-w-36 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg"
      style={{ top: `${(y / H) * 100}%`, ...(left ? { right: `${100 - (x / W) * 100 + 2}%` } : { left: `${(x / W) * 100 + 2}%` }), transform: "translateY(-50%)" }}
    >
      <div className="mb-1 font-semibold">{title}</div>
      {lines.map((l) => (
        <div key={l.label} className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: l.color }} />
          <span className="flex-1 text-gray-600">{l.label}</span>
          <span className="font-semibold tabular-nums">{l.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Columns over time for one measure. */
export function Columns({ data, unit, label, locale, color = SERIES[0] }: { data: Point[]; unit: "day" | "week" | "month"; label: string; locale: string; color?: string }) {
  const rtl = locale !== "en";
  const [box, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(1, ...data.map((p) => p.n)));
  const inner = W - PAD.side * 2;
  const slot = inner / Math.max(1, data.length);
  const bw = Math.max(2, Math.min(28, slot * 0.7));
  const cx = (i: number) => (rtl ? W - PAD.side - slot * (i + 0.5) : PAD.side + slot * (i + 0.5));
  const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / max);
  const every = Math.ceil(data.length / Math.max(2, Math.floor(W / 70)));
  return (
    <div ref={box} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} style={{ direction: "ltr" }} className="block h-auto w-full" role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        <Frame W={W} max={max} locale={locale} rtl={rtl} xLabels={data.map((p, i) => ({ x: cx(i), text: bucketLabel(p.d, unit) })).filter((_, i) => i % every === 0)}>
          {data.map((p, i) => {
            const top = y(p.n), base = y(0);
            const h = Math.max(0, base - top);
            const r = Math.min(4, bw / 2, h);
            return (
              <g key={p.d} onMouseEnter={() => setHover(i)}>
                <rect x={cx(i) - slot / 2} y={PAD.top} width={slot} height={H - PAD.top - PAD.bottom} fill="transparent" />
                {h > 0 && <path d={`M${cx(i) - bw / 2},${base} V${top + r} Q${cx(i) - bw / 2},${top} ${cx(i) - bw / 2 + r},${top} H${cx(i) + bw / 2 - r} Q${cx(i) + bw / 2},${top} ${cx(i) + bw / 2},${top + r} V${base} Z`} fill={color} opacity={hover === null || hover === i ? 1 : 0.45} />}
              </g>
            );
          })}
        </Frame>
      </svg>
      {hover !== null && data[hover] && <Tip W={W} x={cx(hover)} y={y(data[hover].n)} title={bucketLabel(data[hover].d, unit)} lines={[{ color, label, value: fmtN(data[hover].n, locale) }]} />}
    </div>
  );
}

/** Up to three measures of the same kind over time (one axis), with a crosshair. */
export function Lines({ series, unit, locale }: { series: { label: string; data: Point[] }[]; unit: "day" | "week" | "month"; locale: string }) {
  const rtl = locale !== "en";
  const [box, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const len = series[0]?.data.length ?? 0;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.data.map((p) => p.n))));
  const inner = W - PAD.side * 2;
  const x = (i: number) => (len <= 1 ? W / 2 : rtl ? W - PAD.side - (inner * i) / (len - 1) : PAD.side + (inner * i) / (len - 1));
  const y = (v: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - v / max);
  const every = Math.ceil(len / Math.max(2, Math.floor(W / 70)));
  const paths = series.map((s) => s.data.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.n).toFixed(1)}`).join(" "));
  const move = (e: React.MouseEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || len < 1) return;
    const px = ((e.clientX - r.left) / r.width) * W;
    const f = (px - PAD.side) / inner;
    const i = Math.round((rtl ? 1 - f : f) * (len - 1));
    setHover(Math.max(0, Math.min(len - 1, i)));
  };
  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-4 text-xs text-gray-600">
        {series.map((s, k) => (
          <li key={s.label} className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: SERIES[k], height: 2 }} />{s.label}</li>
        ))}
      </ul>
      <div ref={box} className="relative">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} style={{ direction: "ltr" }} className="block h-auto w-full" role="img" aria-label={series.map((s) => s.label).join("، ")} onMouseMove={move} onMouseLeave={() => setHover(null)}>
          <Frame W={W} max={max} locale={locale} rtl={rtl} xLabels={(series[0]?.data ?? []).map((p, i) => ({ x: x(i), text: bucketLabel(p.d, unit) })).filter((_, i) => i % every === 0)}>
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} stroke="#9ca3af" strokeWidth={1} />}
            {paths.map((d, k) => <path key={k} d={d} fill="none" stroke={SERIES[k]} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
            {hover !== null && series.map((s, k) => <circle key={k} cx={x(hover)} cy={y(s.data[hover]?.n ?? 0)} r={4} fill={SERIES[k]} stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />)}
          </Frame>
        </svg>
        {hover !== null && series[0]?.data[hover] && (
          <Tip W={W} x={x(hover)} y={y(Math.max(...series.map((s) => s.data[hover]?.n ?? 0)))} title={bucketLabel(series[0].data[hover].d, unit)} lines={series.map((s, k) => ({ color: SERIES[k], label: s.label, value: fmtN(s.data[hover]?.n ?? 0, locale) }))} />
        )}
      </div>
    </div>
  );
}

/** When customers write: a weekday × hour grid, darker = more messages. */
export function HeatGrid({ cells, dayNames, locale, label }: { cells: { dow: number; h: number; n: number }[]; dayNames: string[]; locale: string; label: string }) {
  const [hover, setHover] = useState<{ dow: number; h: number; n: number } | null>(null);
  const map = new Map(cells.map((c) => [`${c.dow}-${c.h}`, c.n]));
  const max = Math.max(1, ...cells.map((c) => c.n));
  // One-hue sequential ramp (blue), light → dark.
  const ramp = ["#f1f5f9", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"];
  const color = (n: number) => (n ? ramp[Math.min(ramp.length - 1, 1 + Math.floor((n / max) * (ramp.length - 2)))] : ramp[0]);
  return (
    <div className="overflow-x-auto" aria-label={label}>
      <table className="w-full border-separate" style={{ borderSpacing: 2 }}>
        <thead>
          <tr>
            <th />
            {Array.from({ length: 24 }, (_, h) => <th key={h} scope="col" className="text-[10px] font-normal text-gray-500">{h % 3 === 0 ? h : ""}</th>)}
          </tr>
        </thead>
        <tbody>
          {dayNames.map((name, dow) => (
            <tr key={dow}>
              <th scope="row" className="whitespace-nowrap pe-2 text-start text-xs font-normal text-gray-600">{name}</th>
              {Array.from({ length: 24 }, (_, h) => {
                const n = map.get(`${dow}-${h}`) ?? 0;
                return (
                  <td key={h} onMouseEnter={() => setHover({ dow, h, n })} onMouseLeave={() => setHover(null)} title={`${name} ${h}:00 — ${fmtN(n, locale)}`} className="h-5 min-w-4 rounded-[3px]" style={{ background: color(n) }} />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 h-4 text-xs text-gray-600" aria-live="polite">{hover ? `${dayNames[hover.dow]} ${hover.h}:00–${hover.h + 1}:00: ${fmtN(hover.n, locale)}` : ""}</p>
    </div>
  );
}
