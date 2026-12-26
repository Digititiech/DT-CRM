import Link from "next/link";
import { sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { listSavedLists } from "@/lib/contacts/lists";
import { listTags } from "@/lib/contacts/list";
import { AddTagTab } from "./add-tag-tab";
import { contactQueryFrom, contactWhere } from "@/lib/contacts/list";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { ListsManager } from "./manager";

/** Manage smart lists: the saved filters shown as tabs on the customers page. */
export default async function ListsPage() {
  const user = await requireFeature("contacts");
  const actor = actorOf(user);
  const t = await getTranslations("contacts.manage");
  const [lists, tags] = await Promise.all([listSavedLists(actor), listTags(actor)]);
  const counts = await withActor(actor, async (tx) =>
    Promise.all(lists.map(async (l) => (await tx.select({ n: sql<number>`count(*)::int` }).from(s.contact).where(contactWhere(actor, contactQueryFrom(l.query))))[0].n)),
  );
  const admin = user.role === "admin";
  return (
    <div className="flex max-w-4xl flex-col gap-5 px-4 py-6 md:px-8">
      <div>
        <Link href="/contacts" className="text-sm text-muted hover:text-brand">{t("back")}</Link>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-gray-600">{t("help")}</p>
      </div>
      <AddTagTab tags={tags.filter((tg) => !lists.some((l) => l.query === `tag=${tg.id}`)).map((tg) => ({ id: tg.id, name: tg.name }))} />
      <ListsManager
        admin={admin}
        lists={lists.map((l, i) => ({ id: l.id, name: l.name, query: l.query, shared: l.userId === null, pinned: l.pinned, canEdit: l.userId === user.id || admin, count: counts[i] }))}
      />
    </div>
  );
}
