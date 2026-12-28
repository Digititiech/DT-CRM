import Link from "next/link";
import { eq } from "drizzle-orm";
import { getFormatter, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { listForms } from "@/lib/forms/service";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { Icon } from "@/components/icons";
import { CopyLink } from "./copy-link";
import { EmbedCode } from "./embed-code";
import { INSIDE } from "@/lib/forms/staff";
import { embedCode } from "@/lib/forms/embed";

/**
 * Forms for the whole team: open a form to fill it in for a customer (on a call,
 * at the office), or copy its link to send. Building forms stays in settings.
 */
export default async function FormsPage() {
  const user = await requireFeature("forms");
  const t = await getTranslations("formsPage");
  const fmt = await getFormatter();
  const canBuild = user.role === "admin" || abilities(user).extra("forms", "build");
  const forms = (await listForms(actorOf(user))).filter((f) => f.active || canBuild);
  const [co] = await getDb().select({ slug: s.company.slug }).from(s.company).where(eq(s.company.id, user.companyId));
  const base = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  return (
    <div className="flex max-w-5xl flex-col gap-5 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <p className="text-sm text-muted">{t("help")}</p>
        </div>
        {canBuild && (
          <Link href="/settings/forms" className="flex h-10 items-center rounded-[10px] border border-line px-4 text-sm font-semibold hover:bg-background">
            {t("manage")}
          </Link>
        )}
      </div>
      {forms.length === 0 && <p className="rounded-[14px] border border-dashed border-line p-8 text-center text-sm text-muted">{t("none")}</p>}
      <ul className="grid gap-3 md:grid-cols-2">
        {forms.map((f) => {
          const url = `${base}/f/${co?.slug}/${f.slug}`;
          return (
            <li key={f.id} className="flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><Icon name="forms" size={20} /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{f.name}</div>
                  <div className="text-xs text-gray-500">
                    {t("submissions", { n: fmt.number(f.submissions) })}
                    {f.lastSubmission && ` · ${t("last", { when: fmt.relativeTime(new Date(f.lastSubmission)) })}`}
                  </div>
                </div>
                {!f.active && <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{t("inactive")}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a href={`${url}?${INSIDE}`} target="_blank" rel="noreferrer" className="flex h-9 items-center gap-1.5 rounded-[10px] bg-brand px-3.5 text-sm font-semibold text-brand-ink">
                  {t("open")}
                </a>
                <CopyLink url={url} label={t("copy")} done={t("copied")} />
                {canBuild && <Link href={`/settings/forms/${f.id}`} className="text-sm text-muted hover:text-brand">{t("edit")}</Link>}
              </div>
              <EmbedCode code={embedCode(url, f.slug, f.name)} label={t("embedCopy")} done={t("copied")} show={t("embedShow")} help={t("embedHelp")} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
