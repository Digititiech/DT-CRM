import nodemailer from "nodemailer";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { companySmtp, getSmtp, type Smtp } from "./settings";

export type Mail = { to: string; subject: string; html: string; text: string; kind: string; companyId?: string | null };
export type Transport = { sendMail(m: { from: string; to: string; subject: string; html: string; text: string }): Promise<unknown> };

let testTransport: Transport | null = null;
/** Tests replace the SMTP connection with a fake. */
export function setTestTransport(t: Transport | null) {
  testTransport = t;
}

/** Whether emails can go out at all (a test transport counts). */
export async function mailReady(db: Db = getDb()) {
  return !!testTransport || !!(await getSmtp(db));
}

function transportFor(smtp: Smtp): Transport {
  return nodemailer.createTransport({ host: smtp.host, port: smtp.port, secure: smtp.secure, auth: { user: smtp.user, pass: smtp.pass } });
}

/**
 * Sends one email and records the attempt. Never throws for delivery problems
 * (a failed email must not undo the action that triggered it) unless `strict`.
 */
export async function sendMail(m: Mail, opts: { db?: Db; strict?: boolean } = {}) {
  const db = opts.db ?? getDb();
  const log = (status: string, error?: string) =>
    db.insert(s.mailLog).values({ to: m.to, kind: m.kind, status, error: error?.slice(0, 500) ?? null, companyId: m.companyId ?? null });
  if (m.companyId) {
    const { isDemoCompany } = await import("@/lib/platform/demo");
    if (await isDemoCompany(m.companyId, db)) {
      await log("skipped", "demo account: mail is never sent");
      return "skipped" as const;
    }
  }
  const own = testTransport || !m.companyId ? null : await companySmtp(m.companyId, db).catch(() => null);
  const platform = testTransport ? null : await getSmtp(db);
  const send = async (smtp: Smtp | null) => {
    const t = testTransport ?? transportFor(smtp!);
    const from = smtp ? (smtp.fromName ? `"${smtp.fromName.replace(/"/g, "")}" <${smtp.fromEmail}>` : smtp.fromEmail) : "DT-CRM <test@example.test>";
    await t.sendMail({ from, to: m.to, subject: m.subject, html: m.html, text: m.text });
  };
  if (own) {
    try {
      await send(own);
      await log("sent");
      return "sent" as const;
    } catch (e) {
      // The company's own server failed: say so to its admins, then fall back to the platform's mail.
      await log("failed", `company server: ${e instanceof Error ? e.message : String(e)}`);
      await alertCompanyMailFailed(m.companyId!, db).catch(() => undefined);
    }
  }
  if (!testTransport && !platform) {
    await log("skipped", "no mail server configured");
    if (opts.strict) throw new Error("no mail server configured");
    return "skipped" as const;
  }
  try {
    await send(platform);
    await log("sent");
    return "sent" as const;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await log("failed", msg);
    if (opts.strict) throw new Error(msg);
    return "failed" as const;
  }
}

/** One unread alert per admin per day when the company's own mail server fails. */
async function alertCompanyMailFailed(companyId: string, db: Db) {
  const { withSystem } = await import("@/db/client");
  const { and, eq, gt, isNull } = await import("drizzle-orm");
  await withSystem(
    companyId,
    async (tx) => {
      const admins = await tx.select({ id: s.user.id }).from(s.user).where(and(eq(s.user.role, "admin"), eq(s.user.active, true)));
      for (const a of admins) {
        const [recent] = await tx
          .select({ id: s.notification.id })
          .from(s.notification)
          .where(and(eq(s.notification.userId, a.id), eq(s.notification.kind, "mail_failed"), isNull(s.notification.readAt), gt(s.notification.createdAt, new Date(Date.now() - 86_400_000))));
        if (!recent)
          await tx.insert(s.notification).values({ userId: a.id, kind: "mail_failed", title: "خادم بريد الشركة لا يعمل", body: "أُرسلت الرسائل من بريد المنصة. راجع إعدادات البريد.", link: "/settings#mail" });
      }
    },
    db,
  );
}

/** "Send a test" from company settings: uses the company's own server only, to the signed-in user. */
export async function testCompanyMail(companyId: string, to: string, db: Db = getDb()) {
  const own = await companySmtp(companyId, db);
  if (!own) throw new Error("no company mail server saved");
  const t = testTransport ?? transportFor(own);
  const from = own.fromName ? `"${own.fromName.replace(/"/g, "")}" <${own.fromEmail}>` : own.fromEmail;
  await t.sendMail({ from, to, subject: "DT-CRM: test", html: "<p>البريد يعمل ✓</p>", text: "البريد يعمل" });
}
