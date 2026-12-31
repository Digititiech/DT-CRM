import { getTranslations } from "next-intl/server";
import { ActionForm, btnCls } from "@/components/action-form";
import { getDates } from "@/lib/dates-server";
import { requirePlatform } from "@/lib/guard";
import { accessByCompany, lastPrivacyCheck } from "@/lib/privacy/check";
import { runCheckAction } from "./actions";

export const dynamic = "force-dynamic";

/** The daily privacy check and, per company, who reads more than their own customers' chats. The platform admin only. */
export default async function PlatformPrivacy() {
  await requirePlatform("staff");
  const t = await getTranslations("platform.privacy");
  const dt = await getDates();
  const [last, companies] = await Promise.all([lastPrivacyCheck(), accessByCompany()]);
  const bad = !!last && (last.leaks.length > 0 || last.failed.length > 0);
  const card = "rounded-[14px] border border-line bg-surface p-4";
  const group = (label: string, names: string[], cls: string) => (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted">{label} ({names.length})</dt>
      <dd className={`text-sm ${names.length ? cls : "text-subtle"}`}>{names.join("، ") || t("nobody")}</dd>
    </div>
  );
  return (
    <div className="flex max-w-5xl flex-col gap-5 px-4 py-6 md:px-8">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <section aria-labelledby="chk" className={`${card} flex flex-col gap-3 ${bad ? "border-danger" : ""}`}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-60 flex-1">
            <h2 id="chk" className={`font-bold ${bad ? "text-danger" : last ? "text-emerald-700" : ""}`}>{!last ? t("never") : bad ? t("bad", { n: last.leaks.length + last.failed.length }) : t("good")}</h2>
            {last && <p className="text-sm text-muted">{t("when", { at: dt.at(new Date(last.at)), people: last.people, companies: last.companies })}</p>}
          </div>
          <ActionForm action={runCheckAction}><button className={btnCls}>{t("run")}</button></ActionForm>
        </div>
        {bad && (
          <ul className="flex flex-col gap-1 text-sm">
            {last.leaks.map((l, i) => <li key={i}>{t("leak", { company: l.company, person: l.person, n: l.n, what: t(`what.${l.what}`) })}</li>)}
            {last.failed.map((c) => <li key={c}>{t("failed", { company: c })}</li>)}
          </ul>
        )}
      </section>
      <section aria-labelledby="acc" className="flex flex-col gap-3">
        <div>
          <h2 id="acc" className="font-bold">{t("access")}</h2>
          <p className="text-sm text-muted">{t("accessHelp")}</p>
        </div>
        {companies.map((c) => {
          const of = (k: string) => c.people.filter((p) => p.chats === k).map((p) => p.name);
          return (
            <article key={c.id} className={card}>
              <h3 className="mb-2 font-semibold">{c.name}</h3>
              <dl className="grid gap-3 sm:grid-cols-2">
                {group(t("all"), of("all"), "font-semibold text-amber-900")}
                {group(t("numbers"), of("numbers"), "font-semibold text-blue-800")}
                {group(t("customers"), c.people.filter((p) => p.role === "agent" && p.allCustomers).map((p) => p.name), "")}
                {group(t("own"), of("own"), "")}
              </dl>
            </article>
          );
        })}
      </section>
    </div>
  );
}
