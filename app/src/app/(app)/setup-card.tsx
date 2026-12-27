import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { SETUP_STEPS, type SetupKey } from "@/lib/getting-started";
import { hideSetupAction } from "./setup-actions";

/** Getting started, on the home page of a company admin until every step is done or the list is put away. */
export async function SetupCard({ done, open }: { done: Record<SetupKey, boolean>; open: (feature: string) => boolean }) {
  const t = await getTranslations("gettingStarted");
  const steps = SETUP_STEPS.filter((x) => open(x.feature));
  const left = steps.filter((x) => !done[x.key]);
  if (!left.length) return null;
  const n = steps.length - left.length;
  return (
    <section className="rounded-[14px] border border-brand/30 bg-surface p-[18px]">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1">
          <h2 className="text-[17px] font-bold">{t("title")}</h2>
          <p className="text-[13px] text-gray-600">{t("progress", { n, all: steps.length })}</p>
        </div>
        <form action={hideSetupAction}>
          <button className="text-[13px] text-gray-600 underline">{t("hide")}</button>
        </form>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line-soft" aria-hidden>
        <div className="h-full rounded-full bg-brand" style={{ width: `${(n * 100) / steps.length}%` }} />
      </div>
      <ol className="mt-3 divide-y divide-line-soft">
        {steps.map((x) => (
          <li key={x.key} className="flex items-center gap-3 py-2.5">
            <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${done[x.key] ? "border-brand bg-brand text-brand-ink" : "border-line"}`}>{done[x.key] ? "✓" : ""}</span>
            <span className="min-w-0 flex-1">
              <span className={`block text-sm font-semibold ${done[x.key] ? "text-gray-500" : ""}`}>{t(`${x.key}.title`)}</span>
              {!done[x.key] && <span className="block text-[13px] text-gray-600">{t(`${x.key}.help`)}</span>}
            </span>
            {done[x.key] ? (
              <span className="text-xs text-green-700">{t("done")}</span>
            ) : (
              <Link href={x.href} className={`rounded-lg px-3 py-1.5 text-[13px] font-semibold ${x === left[0] ? "bg-brand text-brand-ink" : "border border-line"}`}>{t("go")}</Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
