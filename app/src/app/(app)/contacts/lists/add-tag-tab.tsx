"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { saveListAction } from "../actions";

/** Show a tag as its own tab on the customers page (a smart list of that tag). */
export function AddTagTab({ tags }: { tags: { id: string; name: string }[] }) {
  const t = useTranslations("contacts.manage");
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!tags.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-line bg-surface px-4 py-3 text-sm">
      <span className="font-semibold">{t("tagTab")}</span>
      <select
        aria-label={t("tagTab")}
        value=""
        disabled={pending}
        onChange={(e) => {
          const tag = tags.find((x) => x.id === e.target.value);
          if (!tag) return;
          const f = new FormData();
          f.set("name", tag.name);
          start(async () => {
            await saveListAction(`tag=${tag.id}`, f);
            router.refresh();
          });
        }}
        className="h-9 rounded-[10px] border border-line bg-surface px-2 text-[13px]"
      >
        <option value="">{t("chooseTag")}</option>
        {tags.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
      <span className="text-xs text-muted">{t("tagTabHelp")}</span>
    </div>
  );
}
