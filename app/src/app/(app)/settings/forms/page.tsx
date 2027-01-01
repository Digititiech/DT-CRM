import { requireSettings } from "@/lib/guard";
import Link from "next/link";
import { EmbedCode } from "../../forms/embed-code";
import { INSIDE } from "@/lib/forms/staff";
import { embedCode } from "@/lib/forms/embed";
import { getFormatter, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { listForms } from "@/lib/forms/service";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { eq } from "drizzle-orm";
import { Icon } from "@/components/icons";
import { ConfirmDelete } from "@/components/confirm-delete";
import { deleteFormConfirmed } from "../../delete-actions";

/** Forms list from the design. */
export default async function Forms() {
  const user = await requireSettings("forms");
  const t = await getTranslations("forms");
  const fmt = await getFormatter();
  const forms = await listForms(actorOf(user));
  const [co] = await getDb().select({ slug: s.company.slug }).from(s.company).where(eq(s.company.id, user.companyId));
  const base = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-[22px] font-bold">{t("title")}</h2>
        <Link href="/settings/forms/new" className="flex h-10 items-center rounded-[10px] bg-brand px-4 font-semibold text-brand-ink">+ {t("new")}</Link>
      </div>
      <p className="text-sm text-gray-600">{t("help")}</p>
      {forms.length === 0 && <p className="rounded-[14px] border border-dashed border-line p-6 text-center text-sm text-muted">{t("none")}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {forms.map((f) => {
          const url = `${base}/f/${co?.slug}/${f.slug}`;
          return (
            <div key={f.id} className="flex min-w-0 flex-col gap-2 rounded-[14px] border border-line bg-surface p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-700"><Icon name="forms" size={18} /></span>
                <Link href={`/settings/forms/${f.id}`} className="flex-1 font-semibold text-foreground hover:text-brand">{f.name}</Link>
                {!f.active && <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{t("inactive")}</span>}
              </div>
              <div className="text-xs text-gray-500">
                {t("submissions", { n: fmt.number(f.submissions) })}
                {f.lastSubmission && ` · ${t("last", { when: fmt.relativeTime(new Date(f.lastSubmission)) })}`}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <code dir="ltr" className="min-w-0 flex-1 basis-40 truncate rounded-lg bg-line-soft px-2 py-1 text-xs">{url}</code>
                <a href={`${url}?${INSIDE}`} target="_blank" rel="noreferrer" className="text-xs">{t("open")}</a>
                <Link href={`/settings/forms/${f.id}`} className="text-xs">{t("edit")}</Link>
                <ConfirmDelete variant="icon" action={deleteFormConfirmed.bind(null, f.id)} title={t("deleteTitle", { name: f.name })} body={t("deleteBody")} />
              </div>
              <EmbedCode code={embedCode(url, f.slug, f.name)} label={t("embedCopy")} done={t("copied")} show={t("embedShow")} help={t("embedHelp")} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
