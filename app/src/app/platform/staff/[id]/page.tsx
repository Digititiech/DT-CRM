import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { getPerson, mayHoldPlatform } from "@/lib/platform/people";
import { ActionForm } from "@/components/action-form";
import { PhoneInput } from "@/components/phone-input";
import { btnCls, inputCls } from "@/components/ui-classes";
import { assignAction, clearTwoFactorAction, passwordAction, platformAccessAction, sendLinkAction, signOutAction, updatePersonAction } from "../actions";
import { AssignFields } from "../assign-fields";
import { assignLabels, companyChoices, PlatformPerms, platformAdminOnly } from "../shared";
import { btnGhost, card } from "../ui";

/** One person: their account, every company they work in, and platform access. */
export default async function Person({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const me = await platformAdminOnly();
  const { id } = await params;
  const p = await getPerson(me, id);
  if (!p) notFound();
  if (p.login.id !== id) redirect(`/platform/staff/${p.login.id}`);
  const t = await getTranslations("platform.staff");
  const fmt = await getFormatter();
  const u = p.login;
  const self = u.id === me.id;
  const inIds = new Set(p.seats.map((x) => x.companyId));
  const [choices, al] = [(await companyChoices()).filter((c) => !inIds.has(c.id)), await assignLabels()];
  const pill = "rounded-md px-2 py-0.5 text-xs";
  return (
    <div className="flex max-w-4xl flex-col gap-4 px-4 py-6 md:px-8">
      <div>
        <Link href="/platform/staff" className="text-sm text-brand">{t("title")}</Link>
        <h1 className="mt-1 flex flex-wrap items-center gap-2 text-[22px] font-bold">
          {u.name}
          <span className={`${pill} font-normal ${!p.hasLogin ? "bg-amber-100 text-amber-900" : u.active ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`}>{t(`status.${!p.hasLogin ? "invited" : u.active ? "active" : "inactive"}`)}</span>
        </h1>
        <p className="text-sm text-muted"><bdi dir="ltr">{u.email}</bdi></p>
      </div>
      {(await searchParams).new && <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-900">{t(p.hasLogin ? "createdWithPassword" : "createdInvited")}</p>}

      <section className={`${card} grid gap-3`}>
        <div>
          <h2 className="font-bold">{t("companies")}</h2>
          <p className="text-sm text-muted">{t("seatsHelp")}</p>
        </div>
        {p.seats.length === 0 ? <p className="text-sm text-muted">{t("noCompanies")}</p> : (
          <ul className="grid gap-2">
            {p.seats.map((x) => (
              <li key={x.companyId}>
                <Link href={`/platform/staff/${u.id}/${x.companyId}`} className="flex min-h-12 flex-wrap items-center gap-2 rounded-[10px] border border-line px-3 py-2 hover:bg-background">
                  <span className="min-w-0 flex-1 truncate font-semibold">{x.company}</span>
                  <span className={`${pill} bg-line-soft`}>{t(`roles.${x.row.role}`)}</span>
                  {!x.row.active && p.hasLogin && <span className={`${pill} bg-gray-200 text-gray-700`}>{t("status.inactive")}</span>}
                  {x.status !== "active" && x.status !== "trial" && <span className={`${pill} bg-amber-100 text-amber-900`}>{t("companyStopped")}</span>}
                  <span className="text-sm font-semibold text-brand">{t("manage")}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {choices.length > 0 && (
          <details className="rounded-[10px] border border-dashed border-gray-300 px-3 py-2.5" key={p.seats.length}>
            <summary className="cursor-pointer text-sm font-semibold text-brand">+ {t("assign")}</summary>
            <ActionForm action={assignAction.bind(null, u.id)} className="mt-3 grid gap-3">
              <AssignFields companies={choices} {...al} />
              <p className="text-xs text-muted">{t("assignNote")}</p>
              <button className={`${btnCls} justify-self-start`}>{t("assign")}</button>
            </ActionForm>
          </details>
        )}
      </section>

      <section className={`${card} grid gap-3`}>
        <h2 className="font-bold">{t("details")}</h2>
        <ActionForm action={updatePersonAction.bind(null, u.id)} className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">{t("name")}<input name="name" required defaultValue={u.name} className={inputCls} /></label>
          <label className="grid gap-1 text-sm">{t("email")}<input name="email" type="email" required dir="ltr" defaultValue={u.email} className={inputCls} /></label>
          <div className="grid gap-1 text-sm">{t("phone")}<PhoneInput name="phone" defaultValue={u.phone ?? ""} label={t("phone")} /></div>
          <label className="flex items-center gap-2 text-sm sm:self-end sm:pb-2">
            <input type="checkbox" name="active" defaultChecked={u.active || !p.hasLogin} disabled={self} /> {t("active")}
          </label>
          {self && <input type="hidden" name="active" value="on" />}
          <p className="text-xs text-muted sm:col-span-2">{t("detailsNote")}</p>
          <button className={`${btnCls} justify-self-start`}>{t("save")}</button>
        </ActionForm>
      </section>

      <section className={`${card} grid gap-4`}>
        <h2 className="font-bold">{t("signIn")}</h2>
        <ActionForm action={passwordAction.bind(null, u.id)} resetOnSuccess className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <label className="grid gap-1 text-sm">{t("newPassword")}<input name="password" type="password" required minLength={10} dir="ltr" autoComplete="new-password" className={inputCls} /></label>
          <button className={btnCls}>{t("setPassword")}</button>
        </ActionForm>
        <div className="flex flex-wrap items-start gap-2">
          <ActionForm action={sendLinkAction.bind(null, u.id)}><button className={btnGhost}>{t(p.hasLogin ? "sendReset" : "sendInvite")}</button></ActionForm>
          {p.sessions.length > 0 && <ActionForm action={signOutAction.bind(null, u.id)}><button className={btnGhost}>{t("signOutAll", { n: p.sessions.length })}</button></ActionForm>}
          {u.twoFactorEnabled && <ActionForm action={clearTwoFactorAction.bind(null, u.id)}><button className={btnGhost}>{t("clear2fa")}</button></ActionForm>}
        </div>
        <p className="text-xs text-muted">
          {p.sessions[0] ? t("lastLogin", { at: fmt.dateTime(p.sessions[0].at, { dateStyle: "medium", timeStyle: "short" }) }) : t("noSession")} {t("passwordNote")}
        </p>
      </section>

      {mayHoldPlatform(p) && !self && (
        <section className={`${card} grid gap-3`}>
          <div>
            <h2 className="font-bold">{t("platformAccess")}</h2>
            <p className="text-sm text-muted">{t("platformHelp")}</p>
          </div>
          <ActionForm action={platformAccessAction.bind(null, u.id)} className="grid gap-3">
            <fieldset className="flex flex-wrap gap-4 text-sm">
              <legend className="sr-only">{t("role")}</legend>
              {(["none", "staff", "admin"] as const).filter((r) => r !== "none" || p.seats.length).map((r) => (
                <label key={r} className="flex items-center gap-1.5"><input type="radio" name="role" value={r} defaultChecked={(u.platformRole ?? "none") === r} />{t(`access.${r}`)}</label>
              ))}
            </fieldset>
            <PlatformPerms current={(u.platformPermissions ?? {}) as Record<string, boolean>} />
            <p className="text-xs text-muted">{t("adminNote")}</p>
            <button className={`${btnCls} justify-self-start`}>{t("save")}</button>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
