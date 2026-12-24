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
  const smtp = testTransport ? null : ((m.companyId ? await companySmtp(m.companyId, db).catch(() => null) : null) ?? (await getSmtp(db)));
  if (!testTransport && !smtp) {
    await log("skipped", "no mail server configured");
    if (opts.strict) throw new Error("no mail server configured");
    return "skipped" as const;
  }
  try {
    const t = testTransport ?? transportFor(smtp!);
    const from = smtp ? (smtp.fromName ? `"${smtp.fromName.replace(/"/g, "")}" <${smtp.fromEmail}>` : smtp.fromEmail) : "DT-CRM <test@example.test>";
    await t.sendMail({ from, to: m.to, subject: m.subject, html: m.html, text: m.text });
    await log("sent");
    return "sent" as const;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await log("failed", msg);
    if (opts.strict) throw new Error(msg);
    return "failed" as const;
  }
}
