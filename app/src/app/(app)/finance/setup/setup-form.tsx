"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CountrySelect } from "@/components/country-select";
import { cleanTrn, COUNTRY, trnOk, type CountryCode } from "@/lib/settings/country";
import { financeSetupAction } from "../actions";

export type SetupValues = { country: CountryCode; currency: string; legalNameAr: string; legalNameEn: string; vatStatus: "unset" | "registered" | "not_registered"; trn: string; rate: number; quotePrefix: string; invoicePrefix: string; creditPrefix: string; discountCap: number };
const field = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand disabled:bg-line-soft";
const lab = "flex flex-col gap-1.5 text-sm";

export function SetupForm({ init, back, company, finance = true, guide = false }: { init: SetupValues; back: string; company: boolean; finance?: boolean; guide?: boolean }) {
  const t = useTranslations("finance.setup");
  const f = useTranslations("finance");
  const locale = useLocale();
  const router = useRouter();
  const [v, setV] = useState(init);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (p: Partial<SetupValues>) => setV((x) => ({ ...x, ...p }));
  const rule = COUNTRY[v.country];
  const registered = v.vatStatus === "registered";
  const badTrn = registered && v.trn.trim() !== "" && !trnOk(cleanTrn(v.trn), v.country);
  const ready = (v.legalNameAr.trim() || v.legalNameEn.trim()) && (!finance || (v.vatStatus !== "unset" && (!registered || (trnOk(cleanTrn(v.trn), v.country) && v.rate > 0)) && v.quotePrefix && v.invoicePrefix && v.creditPrefix));
  const year = new Date().getFullYear();
  return (
    <form
      className="flex max-w-2xl flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await financeSetupAction(v);
          if (!r.ok) return setError(r.error);
          router.push(back);
          router.refresh();
        });
      }}
    >
      <div>
        <h2 className="text-lg font-bold">{t(guide ? "guideTitle" : "title")}</h2>
        <p className="text-sm text-muted">{t(guide ? "guideHelp" : "help")}</p>
      </div>
      {!company && <p className="text-sm text-muted">{t("companyLocked")}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={lab}>
          {t("country")}
          <CountrySelect
            locale={locale}
            disabled={!company}
            value={v.country}
            onChange={(e) => {
              const c = e.target.value as CountryCode;
              set({ country: c, currency: c === "OTHER" ? v.currency : COUNTRY[c].currency, rate: COUNTRY[c].vat || v.rate });
            }}
            className={field}
          />
        </label>
        <div className={lab}>
          {t("currency")}
          <span dir="ltr" className="flex h-10 items-center rounded-[10px] bg-line-soft px-3 font-semibold">{v.currency}</span>
        </div>
        <label className={lab}>
          {t("legalAr")}
          <input value={v.legalNameAr} disabled={!company} onChange={(e) => set({ legalNameAr: e.target.value })} className={field} />
        </label>
        <label className={lab}>
          {t("legalEn")}
          <input value={v.legalNameEn} disabled={!company} dir="ltr" onChange={(e) => set({ legalNameEn: e.target.value })} className={field} />
        </label>
      </div>
      {v.currency !== init.currency && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t("currencyChange", { from: init.currency, to: v.currency })}</p>}
      {finance && <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold">{t("vat")}</legend>
        {(["registered", "not_registered"] as const).map((k) => (
          <label key={k} className={`flex cursor-pointer items-start gap-3 rounded-[10px] border p-3 text-sm ${v.vatStatus === k ? "border-brand bg-brand-soft" : "border-line"}`}>
            <input type="radio" name="vat" checked={v.vatStatus === k} onChange={() => set({ vatStatus: k, rate: k === "registered" ? v.rate || rule.vat : v.rate })} className="mt-0.5 h-4 w-4 accent-brand" />
            <span>
              <span className="block font-semibold">{t(k)}</span>
              <span className="text-muted">{t(`${k}_help`)}</span>
            </span>
          </label>
        ))}
      </fieldset>}
      {finance && registered && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={lab}>
            {f("set_trn")}
            <input value={v.trn} dir="ltr" placeholder={rule.trnExample} onChange={(e) => set({ trn: e.target.value })} aria-invalid={badTrn || undefined} className={`${field} ${badTrn ? "!border-danger" : ""}`} />
            {rule.trn && <span className={`text-xs ${badTrn ? "text-danger" : "text-subtle"}`}>{locale === "en" ? rule.trnEn : rule.trnAr}</span>}
          </label>
          <label className={lab}>
            {f("set_rate")}
            <input type="number" min={0.01} max={100} step="0.01" value={v.rate} dir="ltr" onChange={(e) => set({ rate: Number(e.target.value) })} className={field} />
          </label>
        </div>
      )}
      {finance && <div className="grid gap-4 sm:grid-cols-3">
        {(["quotePrefix", "invoicePrefix", "creditPrefix"] as const).map((k) => (
          <label key={k} className={lab}>
            {f(({ quotePrefix: "set_qp", invoicePrefix: "set_ip", creditPrefix: "set_cp" } as const)[k])}
            <input value={v[k]} required maxLength={8} pattern="[A-Za-z0-9\-]+" dir="ltr" onChange={(e) => set({ [k]: e.target.value })} className={field} />
            <span dir="ltr" className="text-xs text-subtle rtl:text-end">{v[k]}-{year}-0001</span>
          </label>
        ))}
      </div>}
      {finance && (
        <label className={`${lab} max-w-sm`}>
          {t("cap")}
          <input type="number" min={0} max={100} step="0.01" value={v.discountCap} dir="ltr" onChange={(e) => set({ discountCap: Number(e.target.value) })} className={field} />
          <span className="text-xs text-subtle">{t("capHelp")}</span>
        </label>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={!ready || pending} className="h-10 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink disabled:opacity-50">{t(guide ? "next" : "save")}</button>
        {!ready && <span className="text-sm text-muted">{t("incomplete")}</span>}
      </div>
    </form>
  );
}
