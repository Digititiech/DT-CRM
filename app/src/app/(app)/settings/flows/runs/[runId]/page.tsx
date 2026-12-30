import { getDates } from "@/lib/dates-server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { finErr } from "@/lib/finance/errors";
import { abilities, requireSettings } from "@/lib/guard";
import { NOTES_TEXT, actionDef } from "@/lib/flows/registry";
import { getRun } from "@/lib/flows/service";
import { walkSteps } from "@/lib/flows/types";
import { RunButtons } from "../../[id]/run-controls";

const DOT: Record<string, string> = { done: "bg-emerald-600", skipped: "bg-gray-400", failed: "bg-red-600" };
const OWN: [RegExp, string][] = [[/a line has no price/, "بند بلا سعر: تأكد أن الحقل المستخدم للسعر معبأ عند العميل."], [/product or service was deleted/, "الخدمة أو المنتج المختار محذوف."], [/waiting time/, "مدة الانتظار يجب أن تكون أكبر من صفر."]];

/** One run, step by step, in plain words. */
export default async function RunPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const user = await requireSettings("flows");
  const ab = abilities(user);
  if (!ab.extra("flows", "runs")) redirect("/settings/flows");
  const r = await getRun(actorOf(user), runId).catch(() => null);
  if (!r) notFound();
  const [t, fmt, locale] = [await getTranslations("flows"), await getFormatter(), await getLocale()];
  const dt = await getDates();
  const en = locale === "en";
  const order = [...walkSteps(r.def.steps)].map((x) => x.id);
  const at = (d: Date | string) => dt.at(d);
  const why = (m: string) => (en ? m : (OWN.find(([re]) => re.test(m))?.[1] ?? finErr(m, "ar")));
  const going = r.run.status === "queued" || r.run.status === "waiting";
  return (
    <div className="flex min-w-0 max-w-3xl flex-col gap-4">
      <Link href={`/settings/flows/${r.run.flowId}?tab=runs`} className="self-start text-sm text-brand underline">{r.flowName}</Link>
      <h1 className="text-[22px] font-bold">{t("runOf", { name: r.contactName || t("noCustomer") })}</h1>
      <p className="text-sm text-muted">
        {t(`st_${r.run.status}` as "st_done")} · {at(r.run.createdAt)} · {t("version", { n: r.version })}
        {r.run.status === "waiting" && <> · {t("resumes", { when: at(r.run.wakeAt) })}</>}
        {r.run.contactId && <> · <Link href={`/contacts/${r.run.contactId}`} className="text-brand underline">{r.contactName || t("phone")}</Link></>}
      </p>
      {ab.can("flows", "write") && ab.extra("flows", "run") && <div className="flex flex-wrap gap-2"><RunButtons id={runId} going={going} failed={r.run.status === "failed"} /></div>}
      <section className="rounded-[14px] border border-line bg-surface p-4">
        <h2 className="mb-3 font-bold">{t("stepsDone")}</h2>
        {r.steps.length === 0 && <p className="text-sm text-muted">{t("notStarted")}</p>}
        <ol className="flex flex-col gap-4">
          {r.steps.map((l) => {
            const a = actionDef(l.type);
            const d = l.data as Record<string, string | undefined>;
            const n = order.indexOf(l.stepId) + 1;
            return (
              <li key={l.id} className="flex gap-3">
                <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${DOT[l.status]}`} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-semibold">{a ? (en ? a.en : a.ar) : t("startStep")} <span className="text-xs font-normal text-subtle">{n > 0 ? `${t("step", { n })} · ` : ""}{t(`s_${l.status}` as "s_done")} · {at(l.at)}</span></span>
                  {l.note && <span className="text-sm text-muted">{NOTES_TEXT[l.note]?.[en ? "en" : "ar"] ?? l.note}{d.at ? ` · ${at(d.at)}` : ""}{d.until ? ` · ${at(d.until)}` : ""}</span>}
                  {(d.number || d.total || d.amount) && <span className="text-sm text-muted">{[d.number, d.total ?? d.amount, d.currency].filter(Boolean).join(" · ")}{d.docId && <> · <Link className="text-brand underline" href={`/finance/docs/${d.docId}`}>{en ? "Open" : "فتح"}</Link></>}</span>}
                  {d.error && <span role="alert" className="text-sm text-danger">{why(d.error)}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
