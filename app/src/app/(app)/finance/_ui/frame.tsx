import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/700.css";
import "@fontsource/cairo/400.css";
import "@fontsource/cairo/700.css";
import "@fontsource/tajawal/400.css";
import "@fontsource/tajawal/700.css";
import "@fontsource/noto-naskh-arabic/400.css";
import "@fontsource/noto-naskh-arabic/700.css";
import type { CSSProperties, ReactNode } from "react";
import { FONT_STACK, type Design } from "@/lib/finance/design";

/** Where a sheet finds the company's pictures (logo and stamp), per page. */
export type SheetAssets = { logo?: string | null; stamp?: string | null };

/** The look of each ready layout; the company's accent colour and font go on top. */
export function look(d: Design) {
  const a = d.accent;
  const tint = `${a}14`;
  switch (d.layout) {
    case "modern":
      return {
        frame: "rounded-[14px] border border-gray-200",
        header: "rounded-xl px-6 py-5 text-white",
        headerStyle: { background: a } as CSSProperties,
        headerMuted: "text-white/80",
        center: false,
        thead: "text-xs",
        theadStyle: { background: tint, color: a } as CSSProperties,
        totalRow: "rounded-lg px-3 py-2 text-white",
        totalStyle: { background: a } as CSSProperties,
        rule: "border-gray-200",
        titleStyle: {} as CSSProperties,
      };
    case "minimal":
      return {
        frame: "rounded-[14px] border border-gray-100",
        header: "border-b border-gray-200 pb-6",
        headerStyle: {} as CSSProperties,
        headerMuted: "text-gray-500",
        center: false,
        thead: "border-b border-gray-300 text-xs text-gray-500",
        theadStyle: {} as CSSProperties,
        totalRow: "border-t border-gray-300 pt-2",
        totalStyle: {} as CSSProperties,
        rule: "border-gray-100",
        titleStyle: { color: a } as CSSProperties,
      };
    case "formal":
      return {
        frame: "border-[3px] border-double",
        header: "border-b-2 pb-5",
        headerStyle: { borderColor: a } as CSSProperties,
        headerMuted: "text-gray-600",
        center: true,
        thead: "border-y-2 text-xs",
        theadStyle: { borderColor: a, background: tint } as CSSProperties,
        totalRow: "border-y-2 py-2",
        totalStyle: { borderColor: a } as CSSProperties,
        rule: "border-gray-300",
        titleStyle: { color: a } as CSSProperties,
      };
    default:
      return {
        frame: "rounded-[14px] border border-line",
        header: "border-b-2 pb-5",
        headerStyle: { borderColor: a } as CSSProperties,
        headerMuted: "text-gray-600",
        center: false,
        thead: "border-y border-gray-300 bg-gray-50 text-xs text-gray-600",
        theadStyle: {} as CSSProperties,
        totalRow: "border-t-2 pt-2",
        totalStyle: { borderColor: a } as CSSProperties,
        rule: "border-gray-200",
        titleStyle: {} as CSSProperties,
      };
  }
}

/** The printable page: paper, font and the faint cancelled mark. */
export function Paper({ design, void: voided, voidMark, children }: { design: Design; void?: boolean; voidMark?: string; children: ReactNode }) {
  const L = look(design);
  return (
    <article
      style={{ fontFamily: FONT_STACK[design.font], ...(design.layout === "formal" ? { borderColor: design.accent } : {}) }}
      className={`relative mx-auto w-full max-w-[820px] bg-white p-4 text-[13px] text-ink shadow-sm sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none ${L.frame}`}
    >
      {voided && <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center text-[96px] font-black text-red-600/10 -rotate-12">{voidMark}</div>}
      {children}
    </article>
  );
}

type Seller = Record<string, string>;

/** Company block and the document's title and number, in the chosen layout. */
export function SheetHeader({ design, seller, assets, title, titleEn, number, trnLabel }: { design: Design; seller: Seller; assets: SheetAssets; title: string; titleEn?: string; number: string; trnLabel: string }) {
  const L = look(design);
  const logo = design.showLogo && seller.logo && assets.logo;
  const company = (
    <div className={`flex items-start gap-3 ${L.center ? "flex-col items-center text-center" : "min-w-0 sm:max-w-[60%]"}`}>
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" className={`${L.center ? "h-16 w-16" : "h-14 w-14"} rounded-lg bg-white object-contain`} />
      )}
      <div className="flex flex-col gap-0.5">
        <span className="text-base font-bold">{seller.name || seller.nameEn}</span>
        {seller.nameEn && seller.nameEn !== seller.name && <span className={`text-xs ${L.headerMuted}`}><bdi dir="ltr">{seller.nameEn}</bdi></span>}
        {seller.address && <span className={`text-xs ${L.headerMuted}`}>{seller.address}</span>}
        {(seller.phone || seller.email) && <span className={`text-xs ${L.headerMuted}`}><bdi dir="ltr">{[seller.phone, seller.email].filter(Boolean).join("  ·  ")}</bdi></span>}
        {seller.trn && <span className="text-xs">{trnLabel}: <b dir="ltr">{seller.trn}</b></span>}
      </div>
    </div>
  );
  const heading = (
    <div className={`flex flex-col gap-1 ${L.center ? "items-center text-center" : "items-end text-end"}`}>
      <span className="text-2xl font-black tracking-tight" style={L.titleStyle}>{title}</span>
      {design.englishTitle && titleEn && titleEn !== title && <span dir="ltr" className={`text-xs ${L.headerMuted}`}>{titleEn}</span>}
      <span dir="ltr" className="text-base font-semibold">{number}</span>
    </div>
  );
  return (
    <header style={L.headerStyle} className={`${L.header} ${L.center ? "flex flex-col items-center gap-4" : "flex flex-wrap items-start justify-between gap-6"}`}>
      {company}
      {heading}
    </header>
  );
}

/** How the customer accepted (quote) or confirmed receipt (delivery), printed on the document. */
export type Acceptance = { method: string | null; name: string | null; at: string; signature: string | null } | null;

/**
 * The signing area: the company side (stamp) and the customer side. When the customer already
 * answered, their side shows how: drawn signature, link confirmation, or recorded by staff.
 */
export function Signatures({ design, assets, labels, acceptance, always }: {
  design: Design;
  assets: SheetAssets;
  labels: { company: string; customer: string; byLink: string; byStaff: string; bySignature: string; name: string; at: string };
  acceptance: Acceptance;
  /** Show the area even when the company switched blank signature boxes off (an answered document). */
  always?: boolean;
}) {
  if (!design.showSignatures && !(always && acceptance)) return null;
  const stamp = design.showStamp && assets.stamp;
  return (
    <section className="mt-8 grid gap-6 break-inside-avoid sm:grid-cols-2">
      <div className="flex min-h-28 flex-col justify-between gap-2 rounded-lg border border-dashed border-gray-300 p-3">
        <span className="text-xs font-semibold text-gray-500">{labels.company}</span>
        {stamp ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={stamp} alt="" className="h-20 w-auto self-start object-contain" />
        ) : (
          <span className="h-12" />
        )}
      </div>
      <div className="flex min-h-28 flex-col justify-between gap-2 rounded-lg border border-dashed border-gray-300 p-3">
        <span className="text-xs font-semibold text-gray-500">{labels.customer}</span>
        {acceptance ? (
          <div className="flex flex-col gap-1">
            {acceptance.method === "signature" && acceptance.signature && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={acceptance.signature} alt="" className="h-16 w-auto self-start object-contain" />
            )}
            <span className="text-xs font-semibold" style={{ color: design.accent }}>
              {acceptance.method === "signature" ? labels.bySignature : acceptance.method === "staff" ? labels.byStaff : labels.byLink}
            </span>
            {acceptance.name && <span className="text-xs text-gray-700">{labels.name}: {acceptance.name}</span>}
            <span className="text-xs text-gray-500">{labels.at}: {acceptance.at}</span>
          </div>
        ) : (
          <span className="h-12 border-b border-gray-300" />
        )}
      </div>
    </section>
  );
}

export function Footer({ design }: { design: Design }) {
  if (!design.footer.trim()) return null;
  return <footer className="mt-8 border-t border-gray-200 pt-3 text-center text-[11px] text-gray-500 whitespace-pre-wrap">{design.footer}</footer>;
}
