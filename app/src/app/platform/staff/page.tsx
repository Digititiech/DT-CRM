import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { listPeople, PEOPLE_PAGE, type PeopleFilter } from "@/lib/platform/people";
import { avatarColors, initialOf } from "@/lib/ui/avatar";
import { btnCls, inputCls } from "@/components/ui-classes";
import { btnGhost } from "./ui";
import { companyChoices, platformAdminOnly } from "./shared";

type SP = Record<string, string | string[] | undefined>;
const one = <T extends string>(v: SP[string], ok: readonly T[]) => (typeof v === "string" && (ok as readonly string[]).includes(v) ? (v as T) : undefined);

/** Everyone who can sign in: the platform team and every company's people, in one list. */
export default async function People({ searchParams }: { searchParams: Promise<SP> }) {
  const me = await platformAdminOnly();
  const sp = await searchParams;
  const t = await getTranslations("platform.staff");
  const fmt = await getFormatter();
  const companies = await companyChoices();
  const f: PeopleFilter = {
    q: typeof sp.q === "string" ? sp.q.slice(0, 100) : undefined,
    company: one(sp.company, companies.map((c) => c.id)),
    type: one(sp.type, ["platform", "company", "multi"] as const),
    role: one(sp.role, ["admin", "agent"] as const),
    status: one(sp.status, ["active", "inactive", "invited"] as const),
    page: Math.max(1, Math.floor(Number(sp.page)) || 1),
  };
  const rows = await listPeople(me, f);
  const total = rows[0]?.total ?? 0;
  const filtered = !!(f.q || f.company || f.type || f.role || f.status);
  const link = (page: number) => `/platform/staff?${new URLSearchParams(Object.entries({ ...f, page: String(page) }).filter(([, v]) => v) as [string, string][])}`;
  const sel = (name: "company" | "type" | "role" | "status", options: { id: string; name: string }[]) => (
    <select name={name} defaultValue={f[name] ?? ""} aria-label={t(`filter.${name}`)} className={inputCls}>
      <option value="">{t(`filter.${name}`)}</option>
      {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );
  const pill = "rounded-md px-2 py-0.5 text-xs";
  return (
    <div className="flex max-w-6xl flex-col gap-4 px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-bold">{t("title")}</h1>
          <p className="text-sm text-muted">{t("help")}</p>
        </div>
        <Link href="/platform/staff/new" className={`${btnCls} inline-flex items-center`}>+ {t("add")}</Link>
      </div>
      <form className="grid grid-cols-2 gap-2 rounded-[14px] border border-line bg-surface p-3 max-lg:[&>input]:col-span-2 lg:grid-cols-[2fr_1.3fr_1fr_1fr_1fr_auto]">
        <input name="q" type="search" defaultValue={f.q} placeholder={t("search")} aria-label={t("search")} className={inputCls} />
        {sel("company", companies)}
        {sel("type", (["platform", "company", "multi"] as const).map((id) => ({ id, name: t(`type.${id}`) })))}
        {sel("role", (["admin", "agent"] as const).map((id) => ({ id, name: t(`roles.${id}`) })))}
        {sel("status", (["active", "inactive", "invited"] as const).map((id) => ({ id, name: t(`status.${id}`) })))}
        <div className="flex gap-2">
          <button className={btnCls}>{t("apply")}</button>
          {filtered && <Link href="/platform/staff" className={btnGhost}>{t("clear")}</Link>}
        </div>
      </form>
      <p className="text-sm text-muted" role="status">{t("count", { n: total })}</p>
      <ul className="divide-y divide-line-soft rounded-[14px] border border-line bg-surface">
        {rows.length === 0 && <li className="p-8 text-center text-muted">{t(filtered ? "noMatch" : "empty")}</li>}
        {rows.map((p) => (
          <li key={p.id}>
            <Link href={`/platform/staff/${p.id}`} className="grid gap-2 px-4 py-3 hover:bg-background md:grid-cols-[1.4fr_2fr_auto] md:items-center md:gap-4">
              <span className="flex min-w-0 items-center gap-2.5">
                <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-semibold" style={avatarColors(p.email)}>{initialOf(p.name)}</span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="block truncate text-start text-xs text-gray-500"><bdi dir="ltr">{p.email}</bdi></span>
                </span>
              </span>
              <span className="flex flex-wrap gap-1.5">
                {p.platform_role && <span className={`${pill} bg-gray-900 text-white`}>{t(p.platform_role === "admin" ? "admin" : "staffRole")}</span>}
                {p.seats.map((c) => (
                  <span key={c.id} className={`${pill} ${c.active ? "bg-line-soft text-gray-800" : "bg-line-soft text-gray-500 line-through"}`}>
                    {c.company} · {t(`roles.${c.role}`)}
                  </span>
                ))}
              </span>
              <span className="flex items-center gap-2 text-xs text-gray-600 md:justify-end">
                <span className={`${pill} ${!p.has_login ? "bg-amber-100 text-amber-900" : p.active ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`}>{t(`status.${!p.has_login ? "invited" : p.active ? "active" : "inactive"}`)}</span>
                {p.last_login && <span>{t("lastLogin", { at: fmt.dateTime(new Date(p.last_login), { dateStyle: "medium" }) })}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {total > PEOPLE_PAGE && (
        <nav className="flex items-center gap-3 text-sm" aria-label={t("pages")}>
          {f.page! > 1 && <Link href={link(f.page! - 1)} className={btnGhost}>{t("prev")}</Link>}
          <span className="text-muted">{f.page} / {Math.ceil(total / PEOPLE_PAGE)}</span>
          {f.page! * PEOPLE_PAGE < total && <Link href={link(f.page! + 1)} className={btnGhost}>{t("next")}</Link>}
        </nav>
      )}
    </div>
  );
}
