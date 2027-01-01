import Link from "next/link";
import { useTranslations } from "next-intl";
import type { SetupGap } from "@/lib/finance/readiness";

/** What is still missing before anything can be issued, and where to fill it in. */
export function SetupNotice({ gaps, admin, back }: { gaps: SetupGap[]; admin: boolean; back?: string }) {
  const t = useTranslations("finance.setup");
  if (!gaps.length) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-[14px] border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 print:hidden">
      <div className="min-w-60 flex-1">
        <p className="font-semibold">{t("blocked")}</p>
        <ul className="mt-1 list-inside list-disc">
          {gaps.map((g) => <li key={g}>{t(`gap_${g}`)}</li>)}
        </ul>
      </div>
      {admin ? (
        <Link href={`/finance/setup${back ? `?back=${encodeURIComponent(back)}` : ""}`} className="flex h-10 items-center rounded-[10px] bg-brand px-4 font-semibold text-brand-ink">{t("open")}</Link>
      ) : (
        <span>{t("askAdmin")}</span>
      )}
    </div>
  );
}
