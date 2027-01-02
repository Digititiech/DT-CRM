import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { asc } from "drizzle-orm";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { actorOf, requireUser } from "@/lib/auth";
import { abilities } from "@/lib/guard";
import { financeGaps } from "@/lib/finance/readiness";
import { getFinanceSettings } from "@/lib/finance/settings";
import { GUIDE_STEPS, type GuideStep } from "@/lib/getting-started";
import { isNumber } from "@/lib/inbox/number-summary";
import { DAYS, getCompanySettings } from "@/lib/settings/company";
import { SetupForm } from "../finance/setup/setup-form";
import { LinkPanel } from "../settings/numbers/link-panel";
import { leaveGuideAction } from "./actions";
import { HoursStep, NumberStep, TemplateStep } from "./steps";

/** The guided setup of a new company, step by step: what its first message and its first invoice need. */
export default async function Start({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/?denied=settings");
  const ab = abilities(user);
  const t = await getTranslations("start");
  const sp = await searchParams;
  const NEEDS: Record<GuideStep, string> = { basics: "company", hours: "company", number: "numbers", template: "templates" };
  const steps = GUIDE_STEPS.filter((x) => ab.can(NEEDS[x], "write"));
  if (!steps.length) redirect("/");
  const d = await withActor(actorOf(user), async (tx) => ({
    cs: await getCompanySettings(tx),
    fin: await getFinanceSettings(tx),
    gaps: await financeGaps(tx),
    numbers: await tx.select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label, phone: s.whatsappNumber.phone, status: s.whatsappNumber.status, linkRefused: s.whatsappNumber.linkRefused }).from(s.whatsappNumber).where(isNumber).orderBy(asc(s.whatsappNumber.createdAt)),
    templates: await tx.select({ id: s.messageTemplate.id, name: s.messageTemplate.name }).from(s.messageTemplate).orderBy(asc(s.messageTemplate.createdAt)).limit(5),
  }));
  const finance = ab.can("finance", "write");
  const named = !!(d.cs.company.legalNameAr || d.cs.company.legalNameEn);
  const done: Record<GuideStep, boolean> = { basics: finance ? d.gaps.length === 0 : named, hours: Object.values(d.cs.region.workingHours).some((x) => x.open), number: d.numbers.some((n) => n.status === "connected"), template: d.templates.length > 0 };
  const step = steps.find((x) => x === sp.step) ?? (sp.step === "end" ? null : (steps.find((x) => !done[x]) ?? null));
  const at = step ? steps.indexOf(step) : steps.length;
  const next = `/start?step=${steps[at + 1] ?? "end"}`;
  const open = DAYS.filter((x) => d.cs.region.workingHours[x].open);
  const first = d.cs.region.workingHours[open[0] ?? "sun"];
  const later = (
    <form action={leaveGuideAction}>
      <button className="h-10 text-sm text-muted underline">{t("later")}</button>
    </form>
  );
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">{t("title", { company: user.companyName ?? "" })}</h1>
          <p className="mt-1 text-sm text-muted">{t("help")}</p>
        </div>
        {step && later}
      </div>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {steps.map((x, i) => (
          <li key={x}>
            <Link href={`/start?step=${x}`} aria-current={x === step ? "step" : undefined} className={`flex h-full items-center gap-2 rounded-xl border p-2.5 text-[13px] text-foreground ${x === step ? "border-brand bg-brand-soft font-semibold" : "border-line bg-surface"}`}>
              <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${done[x] ? "border-brand bg-brand text-brand-ink" : "border-line"}`}>{done[x] ? "✓" : i + 1}</span>
              <span>{t(`step_${x}`)}{done[x] && <span className="sr-only"> ({t("isDone")})</span>}</span>
            </Link>
          </li>
        ))}
      </ol>
      <section className="rounded-[14px] border border-line bg-surface p-4 sm:p-6">
        {step === "basics" && (
          <SetupForm
            guide
            finance={finance}
            back={next}
            company
            init={{ country: d.cs.region.country, currency: d.cs.region.currency, legalNameAr: d.cs.company.legalNameAr, legalNameEn: d.cs.company.legalNameEn, vatStatus: d.fin.vatStatus, trn: d.fin.trn, rate: d.fin.defaultTaxRate, quotePrefix: d.fin.quotePrefix, invoicePrefix: d.fin.invoicePrefix, creditPrefix: d.fin.creditPrefix, discountCap: d.fin.discountCap ?? 0 }}
          />
        )}
        {step === "hours" && <HoursStep next={next} days={[...DAYS]} open={open} from={first.from} to={first.to} />}
        {step === "number" && (
          <div className="flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-bold">{t("step_number")}</h2>
              <p className="text-sm text-muted">{t("numberHelp")}</p>
            </div>
            {d.numbers.map((n) => (
              <div key={n.id} className="rounded-[10px] border border-line-soft p-3">
                <p className="mb-2 font-semibold">{n.label} {n.phone && <bdi dir="ltr" className="text-sm font-normal text-muted">+{n.phone}</bdi>} {n.status === "connected" && <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs text-emerald-800">{t("linked")}</span>}</p>
                {n.status !== "connected" && <LinkPanel numberId={n.id} status={n.status} refused={n.linkRefused} />}
              </div>
            ))}
            {d.numbers.length === 0 && <NumberStep />}
            <Link href={next} className={`flex h-10 items-center self-start rounded-[10px] px-5 font-semibold ${done.number ? "bg-brand text-brand-ink" : "border border-line"}`}>{t(done.number ? "next" : "skip")}</Link>
          </div>
        )}
        {step === "template" && <TemplateStep next={next} saved={d.templates.map((x) => x.name)} />}
        {!step && (
          <div className="flex flex-col gap-4">
            <h2 className="text-lg font-bold">{t(steps.every((x) => done[x]) ? "endTitle" : "endLeft")}</h2>
            <ul className="flex flex-col gap-1.5 text-sm">
              {steps.map((x) => (
                <li key={x} className="flex items-center gap-2">
                  <span aria-hidden className={done[x] ? "text-emerald-700" : "text-amber-700"}>{done[x] ? "✓" : "○"}</span>
                  {t(`step_${x}`)}{!done[x] && <Link href={`/start?step=${x}`} className="text-brand underline">{t("complete")}</Link>}
                </li>
              ))}
            </ul>
            <form action={leaveGuideAction}><button className="h-10 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink">{t("finish")}</button></form>
          </div>
        )}
      </section>
    </div>
  );
}
