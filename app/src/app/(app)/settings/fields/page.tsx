import { requireSettings } from "@/lib/guard";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { listContactFields, listTagsForAdmin } from "@/lib/contacts/fields-admin";
import { ContactFields } from "./contact-fields";
import { createTagAction, renameTagAction } from "./actions";
import { deleteTagConfirmed } from "../../delete-actions";
import { ConfirmDelete } from "@/components/confirm-delete";
import Link from "next/link";
import { listTypesForAdmin } from "@/lib/work/types-admin";

/** Customer fields and tags. */
export default async function Fields() {
  const u = await requireSettings("pipelines_setup");
  const a = actorOf(u);
  const t = await getTranslations("settings.fieldsPage");
  const [{ fields, usage, hidden }, tags, types] = await Promise.all([listContactFields(a), listTagsForAdmin(a), listTypesForAdmin(a)]);
  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <section id="fields" className="rounded-[14px] border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">{t("fields")}</h2>
        <p className="mb-3 text-sm text-muted">{t("fieldsHelp")}</p>
        <ContactFields initial={fields} usage={usage} hidden={hidden} />
      </section>
      <section id="cards" className="rounded-[14px] border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">{t("cardFields")}</h2>
        <p className="mb-3 text-sm text-muted">{t("cardFieldsHelp")}</p>
        <ul className="flex flex-col divide-y divide-line-soft">
          {types.map((x) => (
            <li key={x.key} className="flex flex-wrap items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{x.nameAr}{!x.active && <span className="ms-2 text-xs text-muted">({t("hiddenType")})</span>}</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {x.fields.length === 0 && <span className="text-xs text-muted">{t("noCardFields")}</span>}
                  {x.fields.map((f) => <span key={f.key} className="rounded-full bg-line-soft px-2.5 py-0.5 text-xs">{f.labelAr}</span>)}
                </div>
                {(x.rules.lostReasons?.length || x.rules.abandonedReasons?.length) ? (
                  <div className="mt-1.5 text-xs text-muted">
                    {x.rules.lostReasons?.length ? <div>{t("lostList")}: {x.rules.lostReasons.join("، ")}</div> : null}
                    {x.rules.abandonedReasons?.length ? <div>{t("abandonedList")}: {x.rules.abandonedReasons.join("، ")}</div> : null}
                  </div>
                ) : null}
              </div>
              <Link href={`/settings/types/${x.key}#fields`} className="flex h-9 items-center rounded-[10px] border border-line px-3 text-sm font-semibold">{t("editCardFields")}</Link>
            </li>
          ))}
        </ul>
      </section>
      <section id="tags" className="rounded-[14px] border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">{t("tags")}</h2>
        <p className="mb-3 text-sm text-muted">{t("tagsHelp")}</p>
        <form action={createTagAction} className="mb-4 flex gap-2">
          <input name="name" required aria-label={t("newTag")} placeholder={t("newTag")} className="h-10 w-full min-w-0 sm:w-64 rounded-[10px] border border-line px-3 text-sm outline-none focus:border-brand" />
          <button className="h-10 rounded-[10px] border border-line px-4 text-sm font-semibold">+ {t("add")}</button>
        </form>
        {tags.length === 0 && <p className="text-sm text-subtle">{t("noTags")}</p>}
        <ul className="divide-y divide-line-soft">
          {tags.map((tag) => (
            <li key={tag.id} className="flex flex-wrap items-center gap-2 py-2">
              <form action={renameTagAction.bind(null, tag.id)} className="flex min-w-0 flex-1 items-center gap-2">
                <input name="name" defaultValue={tag.name} aria-label={t("rename", { name: tag.name })} className="h-9 min-w-0 flex-1 rounded-lg border border-transparent px-2 text-sm hover:border-line focus:border-brand focus:outline-none" />
                <span className="shrink-0 text-xs text-subtle">{t("used", { n: tag.n })}</span>
                <button className="shrink-0 text-xs text-brand">{t("saveName")}</button>
              </form>
              <ConfirmDelete variant="icon" action={deleteTagConfirmed.bind(null, tag.id)} title={t("delete", { name: tag.name })} body={t("deleteTagBody", { n: tag.n })} />
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">{t("mergeHelp")}</p>
      </section>
    </div>
  );
}
