import { DateInput } from "@/components/date-input";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

const d = (x: Date) => x.toISOString().slice(0, 10);
/** Period presets in Dubai days; the default is this month. */
export function periodOf(sp: { from?: string; to?: string; p?: string }) {
  const now = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date()) + "T12:00:00Z");
  const y = now.getUTCFullYear();
  const mo = now.getUTCMonth();
  const presets: Record<string, [string, string]> = {
    thisMonth: [d(new Date(Date.UTC(y, mo, 1))), d(new Date(Date.UTC(y, mo + 1, 0)))],
    lastMonth: [d(new Date(Date.UTC(y, mo - 1, 1))), d(new Date(Date.UTC(y, mo, 0)))],
    quarter: [d(new Date(Date.UTC(y, mo - (mo % 3), 1))), d(new Date(Date.UTC(y, mo - (mo % 3) + 3, 0)))],
    year: [`${y}-01-01`, `${y}-12-31`],
  };
  const ok = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  const preset = sp.p && presets[sp.p] ? sp.p : ok(sp.from) || ok(sp.to) ? "" : "thisMonth";
  const [from, to] = preset ? presets[preset] : [ok(sp.from) ?? presets.thisMonth[0], ok(sp.to) ?? presets.thisMonth[1]];
  return { from, to, preset };
}

export async function PeriodBar({ path, from, to, preset }: { path: string; from: string; to: string; preset: string }) {
  const t = await getTranslations("finance");
  return (
    <div className="flex flex-wrap items-end gap-2 print:hidden">
      {(["thisMonth", "lastMonth", "quarter", "year"] as const).map((p) => (
        <Link key={p} href={`${path}?p=${p}`} aria-current={preset === p ? "true" : undefined} className={`rounded-full border px-3 py-1 text-sm ${preset === p ? "border-brand bg-brand-soft font-semibold text-brand" : "border-line text-gray-700 hover:bg-background"}`}>
          {t(`p_${p}`)}
        </Link>
      ))}
      <form className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col text-xs text-muted">
          {t("from")}
          <DateInput name="from" defaultValue={from} className="h-9 rounded-[10px] border border-line bg-surface px-2 text-sm text-ink" />
        </label>
        <label className="flex flex-col text-xs text-muted">
          {t("to")}
          <DateInput name="to" defaultValue={to} className="h-9 rounded-[10px] border border-line bg-surface px-2 text-sm text-ink" />
        </label>
        <button className="h-9 rounded-[10px] border border-line px-3 text-sm hover:bg-background">{t("apply")}</button>
      </form>
    </div>
  );
}
