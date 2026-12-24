import Link from "next/link";
import { redirect } from "next/navigation";
import { desc } from "drizzle-orm";
import { getFormatter, getTranslations } from "next-intl/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/db/client";
import * as s from "@/db/schema";
import { getSmtpPublic } from "@/lib/mail/settings";
import { ActionForm } from "@/components/action-form";
import { btnCls, inputCls } from "@/components/ui-classes";
import { saveSmtpAction, testSmtpAction } from "../actions";

export const dynamic = "force-dynamic";

/** The platform's outgoing email (invites, password links, notices). Platform admin only. */
export default async function PlatformSettings() {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  if (u.platformRole !== "admin") redirect("/platform");
  const t = await getTranslations("mailSettings");
  const fmt = await getFormatter();
  const smtp = await getSmtpPublic();
  const log = await getDb().select().from(s.mailLog).orderBy(desc(s.mailLog.createdAt)).limit(15);
  const v = smtp ?? { host: "smtp.gmail.com", port: 465, secure: true, user: "", fromName: "DT-CRM", fromEmail: "", hasPassword: false };
  const color: Record<string, string> = { sent: "text-green-700", failed: "text-red-700", skipped: "text-gray-500" };
  return (
    <div className="min-h-screen bg-background">
      <header className="flex items-center gap-3 bg-gray-900 px-6 py-3 text-white">
        <Link href="/platform" className="text-sm text-gray-300 hover:text-white">← {t("back")}</Link>
        <h1 className="flex-1 font-semibold">{t("title")}</h1>
      </header>
      <main className="mx-auto grid max-w-5xl gap-6 p-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">{t("server")}</h2>
          <p className="text-sm text-muted">{t("help")}</p>
          <ActionForm action={saveSmtpAction} className="grid gap-3">
            <div className="grid grid-cols-[1fr_7rem] gap-2">
              <label className="grid gap-1 text-sm"><span>{t("host")}</span><input name="host" defaultValue={v.host} required dir="ltr" className={inputCls} /></label>
              <label className="grid gap-1 text-sm"><span>{t("port")}</span><input name="port" type="number" defaultValue={v.port} required dir="ltr" className={inputCls} /></label>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="secure" defaultChecked={v.secure} />{t("secure")}</label>
            <label className="grid gap-1 text-sm"><span>{t("user")}</span><input name="user" type="email" defaultValue={v.user} required dir="ltr" autoComplete="off" className={inputCls} /></label>
            <label className="grid gap-1 text-sm">
              <span>{t("pass")}</span>
              <input name="pass" type="password" dir="ltr" autoComplete="new-password" placeholder={v.hasPassword ? t("passKept") : ""} className={inputCls} />
              <span className="text-xs text-subtle">{t("passHelp")}</span>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="grid gap-1 text-sm"><span>{t("fromName")}</span><input name="fromName" defaultValue={v.fromName} className={inputCls} /></label>
              <label className="grid gap-1 text-sm"><span>{t("fromEmail")}</span><input name="fromEmail" type="email" defaultValue={v.fromEmail} dir="ltr" className={inputCls} /></label>
            </div>
            <button className={btnCls}>{t("save")}</button>
          </ActionForm>
        </section>
        <section className="space-y-4">
          <div className="space-y-3 rounded-lg border border-line bg-surface p-4">
            <h2 className="font-semibold">{t("test")}</h2>
            <ActionForm action={testSmtpAction} className="flex gap-2">
              <input name="to" type="email" required dir="ltr" defaultValue={u.email} className={`${inputCls} !w-auto flex-1`} />
              <button className={btnCls}>{t("send")}</button>
            </ActionForm>
          </div>
          <div className="space-y-2 rounded-lg border border-line bg-surface p-4">
            <h2 className="font-semibold">{t("log")}</h2>
            {log.length === 0 && <p className="text-sm text-muted">{t("noLog")}</p>}
            <ul className="space-y-1 text-sm">
              {log.map((m) => (
                <li key={m.id} className="flex flex-wrap gap-x-2">
                  <span className={`font-semibold ${color[m.status] ?? ""}`}>{t(`status.${m.status}` as "status.sent")}</span>
                  <span dir="ltr">{m.to}</span>
                  <span className="text-subtle">{t(`kind.${m.kind.replace(/\./g, "_")}` as "kind.test")}</span>
                  <span className="ms-auto text-xs text-subtle">{fmt.relativeTime(m.createdAt)}</span>
                  {m.error && <span className="w-full text-xs text-red-700" dir="ltr">{m.error}</span>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
