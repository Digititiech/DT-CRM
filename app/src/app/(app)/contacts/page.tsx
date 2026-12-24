import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { listContacts, userNames } from "@/lib/work/service";
import { ActionForm, btnCls, inputCls } from "@/components/action-form";
import { createContactAction } from "./actions";

export default async function Contacts({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const { q = "", page = "1" } = await searchParams;
  const user = (await requireFeature("contacts"));
  const a = actorOf(user);
  const t = await getTranslations("contacts");
  const p = Math.max(1, Number(page) || 1);
  const [rows, users] = await Promise.all([listContacts(a, q, 50, (p - 1) * 50), userNames(a)]);
  const name = new Map(users.map((u) => [u.id, u.name]));
  return (
    <div className="space-y-6 p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <form className="flex gap-2">
          <input name="q" defaultValue={q} placeholder={t("search")} className={`${inputCls} w-72`} />
        </form>
      </div>
      <table className="w-full overflow-hidden rounded-lg border border-line bg-surface text-sm">
        <thead className="bg-background text-muted">
          <tr>
            <th className="p-3 text-start font-medium">{t("name")}</th>
            <th className="p-3 text-start font-medium">{t("phone")}</th>
            <th className="p-3 text-start font-medium">{t("owner")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={3} className="p-4 text-muted">{t("empty")}</td>
            </tr>
          )}
          {rows.map((c) => (
            <tr key={c.id} className="border-t border-line hover:bg-background">
              <td className="p-3">
                <Link href={`/contacts/${c.id}`} className="font-medium text-brand">{c.name ?? "—"}</Link>
              </td>
              <td className="p-3"><bdi dir="ltr">+{c.phone}</bdi></td>
              <td className="p-3">{c.ownerUserId ? name.get(c.ownerUserId) : <span className="text-muted">{t("noOwner")}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex gap-3 text-sm">
        {p > 1 && <Link href={`?q=${encodeURIComponent(q)}&page=${p - 1}`} className="text-brand">‹</Link>}
        {rows.length === 50 && <Link href={`?q=${encodeURIComponent(q)}&page=${p + 1}`} className="text-brand">›</Link>}
      </div>
      <section className="max-w-md rounded-lg border border-line bg-surface p-4">
        <h2 className="mb-3 font-semibold">{t("new")}</h2>
        <ActionForm action={createContactAction} className="grid gap-2">
          <input name="phone" required dir="ltr" placeholder="+971 50 000 0000" className={inputCls} />
          <input name="name" placeholder={t("name")} className={inputCls} />
          <button className={btnCls}>{t("create")}</button>
        </ActionForm>
      </section>
    </div>
  );
}
