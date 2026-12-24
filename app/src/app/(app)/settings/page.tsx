import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { DEFAULT_ASSIGNEE_KEY } from "@/lib/inbox/ingest";
import { COMPLAINT_WATCHERS_KEY } from "@/lib/work/defaults";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { saveGeneralAction } from "./actions";

export default async function General() {
  const u = (await requireUser());
  const t = await getTranslations("settings");
  const { users, current, watchers } = await withActor(actorOf(u), async (tx) => ({
    users: await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).where(eq(s.user.active, true)).orderBy(s.user.name),
    current: (await tx.select().from(s.setting).where(eq(s.setting.key, DEFAULT_ASSIGNEE_KEY)))[0]?.value as string | undefined,
    watchers: ((await tx.select().from(s.setting).where(eq(s.setting.key, COMPLAINT_WATCHERS_KEY)))[0]?.value ?? {}) as Record<string, string[]>,
  }));
  const cats = [
    ["sales", t("watchSales")],
    ["admin", t("watchAdmin")],
    ["general", t("watchGeneral")],
  ] as const;
  return (
    <ActionForm action={saveGeneralAction} className="max-w-2xl space-y-5">
      <label className="block space-y-1">
        <span className="font-medium">{t("defaultAssignee")}</span>
        <select name="defaultAssignee" defaultValue={current ?? ""} className={inputCls}>
          <option value="">{t("none")}</option>
          {users.map((x) => (
            <option key={x.id} value={x.id}>{x.name}</option>
          ))}
        </select>
        <span className="block text-sm text-muted">{t("defaultAssigneeHelp")}</span>
      </label>
      <fieldset className="space-y-3">
        <legend className="font-medium">{t("complaintWatchers")}</legend>
        <p className="text-sm text-muted">{t("complaintWatchersHelp")}</p>
        {cats.map(([k, lbl]) => (
          <div key={k}>
            <div className="text-sm">{lbl}</div>
            <div className="flex flex-wrap gap-3">
              {users.map((x) => (
                <label key={x.id} className="flex items-center gap-1 text-sm">
                  <input type="checkbox" name={`watch_${k}`} value={x.id} defaultChecked={(watchers[k] ?? []).includes(x.id)} /> {x.name}
                </label>
              ))}
            </div>
          </div>
        ))}
      </fieldset>
      <button className={btnCls}>{t("save")}</button>
    </ActionForm>
  );
}
