import { requireSettings } from "@/lib/guard";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { listTypesForAdmin } from "@/lib/work/types-admin";
import { moveTypeAction, setTypeActiveAction } from "./actions";
import { ConfirmDelete } from "@/components/confirm-delete";
import { deleteWorkTypeConfirmed } from "../../delete-actions";

/** Request types: what the boards show, in which order. */
export default async function Types() {
  const u = await requireSettings("pipelines_setup");
  const t = await getTranslations("settings.workTypes");
  const locale = await getLocale();
  const types = await listTypesForAdmin(actorOf(u));
  const keys = types.map((x) => x.key);
  const swap = (i: number, j: number) => {
    const k = [...keys];
    [k[i], k[j]] = [k[j], k[i]];
    return k;
  };
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <p className="text-sm text-muted">{t("help")}</p>
        </div>
        <Link href="/settings/types/new" className="flex h-10 items-center rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">+ {t("new")}</Link>
      </div>
      <ul className="flex flex-col gap-2.5">
        {types.map((x, i) => (
          <li key={x.key} className={`flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-surface p-4 ${x.active ? "" : "opacity-60"}`}>
            <div className="flex flex-col">
              <form action={moveTypeAction.bind(null, swap(i, i - 1))}>
                <button disabled={i === 0} aria-label={t("up", { name: x.nameAr })} className="px-1 text-subtle disabled:opacity-30">▲</button>
              </form>
              <form action={moveTypeAction.bind(null, swap(i, i + 1))}>
                <button disabled={i === types.length - 1} aria-label={t("down", { name: x.nameAr })} className="px-1 text-subtle disabled:opacity-30">▼</button>
              </form>
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold">
                {locale === "en" ? x.nameEn : x.nameAr}
                {!x.active && <span className="ms-2 rounded bg-line-soft px-1.5 text-xs font-normal text-muted">{t("hidden")}</span>}
              </div>
              <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-gray-600">
                {x.stages.map((st) => (
                  <span key={st.key} className="rounded-md bg-line-soft px-2 py-0.5">
                    {locale === "en" ? st.nameEn : st.nameAr} · {x.perStage[st.key] ?? 0}
                  </span>
                ))}
              </div>
              <div className="mt-1 text-xs text-subtle">{t("summary", { fields: x.fields.length, open: x.total })}</div>
            </div>
            <form action={setTypeActiveAction.bind(null, x.key, !x.active)}>
              <button className="text-sm text-muted underline">{x.active ? t("hide") : t("show")}</button>
            </form>
            <Link href={`/settings/types/${x.key}`} className="flex h-9 items-center rounded-[10px] border border-line px-3 text-sm font-semibold">{t("edit")}</Link>
            <ConfirmDelete variant="icon" action={deleteWorkTypeConfirmed.bind(null, x.key)} title={t("deleteTitle", { name: x.nameAr })} body={t("deleteBody")} />
          </li>
        ))}
      </ul>
    </div>
  );
}
