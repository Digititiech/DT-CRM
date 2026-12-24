import { eq } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { seal, unseal } from "@/lib/crypto/seal";
import type { PlatformUser } from "@/lib/platform/companies";

export type Smtp = { host: string; port: number; secure: boolean; user: string; pass: string; fromName: string; fromEmail: string };
type Stored = Omit<Smtp, "pass"> & { passSealed: string };

/** The platform's outgoing mail server: saved settings first, then SMTP_* environment variables. */
export async function getSmtp(db: Db = getDb()): Promise<Smtp | null> {
  const [row] = await db.select().from(s.platformSetting).where(eq(s.platformSetting.key, "smtp"));
  if (row) {
    const v = row.value as Stored;
    return { host: v.host, port: v.port, secure: v.secure, user: v.user, pass: unseal(v.passSealed, "smtp"), fromName: v.fromName, fromEmail: v.fromEmail };
  }
  const e = process.env;
  if (e.SMTP_HOST && e.SMTP_USER && e.SMTP_PASS)
    return {
      host: e.SMTP_HOST,
      port: Number(e.SMTP_PORT ?? 465),
      secure: (e.SMTP_SECURE ?? "true") !== "false",
      user: e.SMTP_USER,
      pass: e.SMTP_PASS,
      fromName: e.SMTP_FROM_NAME ?? "DT-CRM",
      fromEmail: e.SMTP_FROM ?? e.SMTP_USER,
    };
  return null;
}

/** What the settings page may show: never the password itself. */
export async function getSmtpPublic(db: Db = getDb()) {
  const v = await getSmtp(db);
  return v ? { host: v.host, port: v.port, secure: v.secure, user: v.user, fromName: v.fromName, fromEmail: v.fromEmail, hasPassword: !!v.pass } : null;
}

export async function saveSmtp(by: PlatformUser, v: Omit<Smtp, "pass"> & { pass?: string }, db: Db = getDb()) {
  if (by.platformRole !== "admin") throw new Error("forbidden");
  const host = v.host.trim(), user = v.user.trim(), fromEmail = (v.fromEmail || v.user).trim();
  if (!host || !user) throw new Error("host and user are required");
  if (!Number.isInteger(v.port) || v.port < 1 || v.port > 65535) throw new Error("bad port");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) throw new Error("bad sender email");
  let passSealed: string;
  const pass = (v.pass ?? "").replace(/\s+/g, "");
  if (pass) passSealed = seal(pass, "smtp");
  else {
    const [row] = await db.select().from(s.platformSetting).where(eq(s.platformSetting.key, "smtp"));
    if (!row) throw new Error("password is required");
    passSealed = (row.value as Stored).passSealed;
  }
  const value: Stored = { host, port: v.port, secure: v.secure, user, fromName: v.fromName.trim() || "DT-CRM", fromEmail, passSealed };
  await db
    .insert(s.platformSetting)
    .values({ key: "smtp", value })
    .onConflictDoUpdate({ target: s.platformSetting.key, set: { value, updatedAt: new Date() } });
}
