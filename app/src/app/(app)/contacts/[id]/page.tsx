import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { abilities, requireFeature } from "@/lib/guard";
import { TasksBox } from "@/components/tasks-box";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { CONTACT_FIELDS_KEY, type FieldDef } from "@/lib/work/defaults";
import { getContact, listTypes, userNames } from "@/lib/work/service";
import { ActionForm, btnCls, inputCls } from "@/components/action-form";
import { FieldInputs } from "@/components/fields/field-inputs";
import { assignOwnerAction, newTicketAction, saveContactAction, setFollowersAction } from "../actions";

export default async function ContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = (await requireFeature("contacts"));
  const a = actorOf(user);
  const t = await getTranslations("contacts");
  const tw = await getTranslations("work");
  const locale = await getLocale();
  const fmt = await getFormatter();
  const data = await getContact(a, id);
  if (!data) notFound();
  const { contact, followers, conversations, items, history } = data;
  const [users, types, fields] = await Promise.all([
    userNames(a),
    listTypes(a),
    withActor(a, async (tx) => ((await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY)))[0]?.value ?? []) as FieldDef[]),
  ]);
  const active = users.filter((u) => u.active);
  const name = new Map(users.map((u) => [u.id, u.name]));
  const privileged = user.role !== "agent";
  const canFollowers = privileged || contact.ownerUserId === user.id;
  const typeName = (k: string, ar: string, en: string) => (locale === "en" ? en : ar) || k;

  return (
    <div className="grid gap-6 p-8 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <header>
          <h1 className="text-2xl font-semibold">{contact.name ?? "—"}</h1>
          <div className="text-muted">
            <bdi dir="ltr">+{contact.phone}</bdi> · {t("owner")}: {contact.ownerUserId ? name.get(contact.ownerUserId) : t("noOwner")}
          </div>
        </header>

        {abilities(user).can("tasks") && <TasksBox actor={a} contactId={id} canWrite={abilities(user).can("tasks", "write")} />}

        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="mb-3 font-semibold">{t("details")}</h2>
          <ActionForm action={saveContactAction.bind(null, id)} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-sm text-muted">{t("name")}</span>
                <input name="name" defaultValue={contact.name ?? ""} className={inputCls} />
              </label>
              <label className="block space-y-1">
                <span className="text-sm text-muted">{t("email")}</span>
                <input name="email" type="email" dir="ltr" defaultValue={contact.email ?? ""} className={inputCls} />
              </label>
            </div>
            <FieldInputs
              fields={fields}
              values={contact.custom as Record<string, unknown>}
              locale={locale}
              fileLink={(k, i) => `/api/files/contact/${id}/${k}/${i}`}
            />
            <button className={btnCls}>{t("save")}</button>
          </ActionForm>
        </section>

        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="mb-3 font-semibold">{t("tickets")}</h2>
          <ul className="divide-y divide-line">
            {items.map((w) => (
              <li key={w.id} className="flex items-center justify-between py-2">
                <Link href={`/work/item/${w.id}`} className="text-brand">
                  #{w.ref} · {typeName(w.typeKey, w.typeName, w.typeNameEn)}
                </Link>
                <span className="text-sm text-muted">
                  {tw(`statuses.${w.status}`)}
                  {w.archivedAt && ` · ${t("archived")}`}
                </span>
              </li>
            ))}
          </ul>
          <ActionForm action={newTicketAction.bind(null, id)} className="mt-3 flex flex-wrap gap-2">
            <select name="type" className={`${inputCls} w-48`}>
              {types.map((ty) => (
                <option key={ty.key} value={ty.key}>{typeName(ty.key, ty.nameAr, ty.nameEn)}</option>
              ))}
            </select>
            <input name="title" placeholder={tw("titleField")} className={`${inputCls} w-56`} />
            <button className={btnCls}>{t("newTicket")}</button>
          </ActionForm>
        </section>

        {history.length > 0 && (
          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="mb-3 font-semibold">{t("history")}</h2>
            <ul className="space-y-1 text-sm text-muted">
              {history.map((h) => (
                <li key={h.id}>
                  {fmt.dateTime(h.at, { dateStyle: "short", timeStyle: "short" })} · {h.actorUserId ? name.get(h.actorUserId) : "النظام"} · {h.action}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <aside className="space-y-6">
        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="mb-3 font-semibold">{t("conversations")}</h2>
          <ul className="space-y-1">
            {conversations.map((c) => (
              <li key={c.id}>
                <Link href={`/inbox/${c.id}`} className="text-brand">{t("openChat")} · {c.numberLabel}</Link>
              </li>
            ))}
          </ul>
        </section>
        {privileged && (
          <section className="rounded-lg border border-line bg-surface p-4">
            <h2 className="mb-3 font-semibold">{t("owner")}</h2>
            <ActionForm action={assignOwnerAction.bind(null, id)} className="flex gap-2">
              <select name="owner" defaultValue={contact.ownerUserId ?? ""} className={inputCls}>
                <option value="">{t("noOwner")}</option>
                {active.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </select>
              <button className={btnCls}>{t("assign")}</button>
            </ActionForm>
          </section>
        )}
        <section className="rounded-lg border border-line bg-surface p-4">
          <h2 className="mb-3 font-semibold">{t("followers")}</h2>
          {canFollowers ? (
            <ActionForm action={setFollowersAction.bind(null, id)} className="space-y-2">
              {active
                .filter((u) => u.id !== contact.ownerUserId)
                .map((u) => (
                  <label key={u.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="followers" value={u.id} defaultChecked={followers.includes(u.id)} /> {u.name}
                  </label>
                ))}
              <button className={btnCls}>{t("save")}</button>
            </ActionForm>
          ) : (
            <p className="text-sm">{followers.map((f) => name.get(f)).join("، ") || "—"}</p>
          )}
        </section>
      </aside>
    </div>
  );
}
