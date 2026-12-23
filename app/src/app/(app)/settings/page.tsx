import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { actorOf, getSessionUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { DEFAULT_ASSIGNEE_KEY } from "@/lib/inbox/ingest";
import { ActionForm, btnCls, inputCls } from "@/components/action-form";
import { saveGeneralAction } from "./actions";

export default async function General() {
  const u = (await getSessionUser())!;
  const t = await getTranslations("settings");
  const { users, current } = await withActor(actorOf(u), async (tx) => ({
    users: await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).where(eq(s.user.active, true)).orderBy(s.user.name),
    current: (await tx.select().from(s.setting).where(eq(s.setting.key, DEFAULT_ASSIGNEE_KEY)))[0]?.value as string | undefined,
  }));
  return (
    <ActionForm action={saveGeneralAction} className="max-w-md space-y-3">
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
      <button className={btnCls}>{t("save")}</button>
    </ActionForm>
  );
}
