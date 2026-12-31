import { requireSettings } from "@/lib/guard";
import Link from "next/link";
import { inArray } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { getDb, withActor } from "@/db/client";
import * as s from "@/db/schema";
import { can, hasExtra, type Permissions } from "@/lib/permissions/features";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { createUserAction, inviteUserAction } from "../actions";
import { PhoneInput } from "@/components/phone-input";

/** Team table from the design; editing and the permission matrix live on each employee's page. */
export default async function Users() {
  const me = await requireSettings("users");
  const t = await getTranslations("settings");
  const tt = await getTranslations("settings.team");
  const actor = actorOf(me);
  const [users, numbers, handlers] = await withActor(actor, async (tx) => [
    await tx.select().from(s.user).orderBy(s.user.name),
    await tx.select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label, ownerUserId: s.whatsappNumber.ownerUserId }).from(s.whatsappNumber),
    await tx.select({ numberId: s.numberHandler.numberId, userId: s.numberHandler.userId }).from(s.numberHandler),
  ] as const);
  const withLogin = new Set(
    (await getDb().select({ id: s.account.userId }).from(s.account).where(inArray(s.account.userId, users.map((x) => x.loginUserId ?? x.id).concat("-")))).map((r) => r.id),
  );
  const label = new Map(numbers.map((n) => [n.id, n.label]));
  const numbersOf = (uid: string) =>
    [...new Set([...numbers.filter((n) => n.ownerUserId === uid).map((n) => n.id), ...handlers.filter((h) => h.userId === uid).map((h) => h.numberId)])].map((id) => label.get(id)).filter(Boolean);
  const roles = ["agent", "admin"] as const;
  const roleStyle: Record<string, string> = { admin: "bg-violet-100 text-violet-800", manager: "bg-blue-100 text-blue-800", agent: "bg-line-soft text-gray-700" };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-[22px] font-bold">{tt("title")}</h2>
        <details className="relative">
          <summary className="flex h-10 cursor-pointer list-none items-center rounded-[10px] bg-brand px-4 font-semibold text-brand-ink">+ {tt("add")}</summary>
          <div className="absolute end-0 z-20 mt-2 w-80 rounded-xl border border-line bg-surface p-4 shadow-lg">
            <ActionForm action={createUserAction} resetOnSuccess className="grid gap-2">
              <input name="name" required placeholder={t("name")} className={inputCls} />
              <input name="email" type="email" required dir="ltr" placeholder={t("email")} className={inputCls} />
              <PhoneInput name="phone" label={t("userPhone")} />
              <select name="role" defaultValue="agent" className={inputCls} aria-label={tt("cols.role")}>
                {roles.map((r) => (
                  <option key={r} value={r}>{t(`roles.${r}`)}</option>
                ))}
              </select>
              <input name="password" type="password" minLength={10} dir="ltr" autoComplete="new-password" placeholder={t("passwordOptional")} className={inputCls} />
              <p className="text-xs text-subtle">{t("inviteHelp")}</p>
              <button className={btnCls}>{t("addUser")}</button>
            </ActionForm>
          </div>
        </details>
      </div>
      <section className="overflow-x-auto rounded-[14px] border border-line bg-surface">
        <table className="w-full min-w-[820px] text-[13px]">
          <thead>
            <tr className="bg-[#F9FAFB] text-xs text-gray-600">
              {(["employee", "role", "sees", "numbers", "status", "actions"] as const).map((c) => (
                <th key={c} scope="col" className="px-3 py-3 text-start font-semibold first:ps-4">{tt(`cols.${c}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map((x) => {
              const seesAll = x.role !== "agent" || hasExtra({ role: x.role, platformRole: null, permissions: (x.permissions ?? {}) as Permissions }, me.companyFeatures, "contacts", "see_all");
              const nums = numbersOf(x.id);
              const who = { role: x.role, platformRole: null, permissions: (x.permissions ?? {}) as Permissions };
              const chats = !can(who, me.companyFeatures, "inbox") ? "chatsNone" : x.role !== "agent" ? "chatsAll" : hasExtra(who, me.companyFeatures, "inbox", "all_chats") ? "chatsNumbers" : "chatsOwn";
              return (
                <tr key={x.id} className="border-t border-line-soft">
                  <td className="px-3 py-3 ps-4">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-semibold" style={avatarColors(x.email)}>{initialOf(x.name)}</span>
                      <div className="flex flex-col">
                        <span className="font-semibold">{x.name}</span>
                        <span className="text-xs text-gray-500" dir="ltr">{x.email}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3"><span className={`rounded-md px-2 py-0.5 text-xs ${roleStyle[x.role]}`}>{t(`roles.${x.role}`)}</span></td>
                  <td className="px-3 py-3 text-gray-700">{seesAll ? tt("seesAll") : tt("seesOwn")}<span className={`block text-xs ${chats === "chatsAll" ? "font-semibold text-amber-800" : "text-subtle"}`}>{tt(chats)}</span></td>
                  <td className="px-3 py-3 text-gray-700">{nums.length ? nums.join("، ") : tt("none")}</td>
                  <td className="px-3 py-3">
                    {!withLogin.has(x.loginUserId ?? x.id) ? (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">{t("noLogin")}</span>
                    ) : x.active ? (
                      <span className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-800">{tt("statusActive")}</span>
                    ) : (
                      <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{t("inactive")}</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-end gap-2">
                      {x.id !== me.id && (!withLogin.has(x.loginUserId ?? x.id) || !x.active) && (
                        <ActionForm action={inviteUserAction.bind(null, x.id)}>
                          <button className="rounded-md border border-line px-2.5 py-1 text-xs hover:bg-background">{t("sendInvite")}</button>
                        </ActionForm>
                      )}
                      <Link href={`/settings/users/${x.id}`} className="rounded-md border border-line px-2.5 py-1 text-xs text-foreground hover:bg-background">{tt("edit")}</Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
