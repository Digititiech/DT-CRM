import { eq, inArray } from "drizzle-orm";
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
  return v ? { provider: (v.host === "smtp.gmail.com" ? "gmail" : "smtp") as "gmail" | "smtp", host: v.host, port: v.port, secure: v.secure, user: v.user, fromName: v.fromName, fromEmail: v.fromEmail, hasPassword: !!v.pass } : null;
}

export async function saveSmtp(by: PlatformUser, v: Omit<Smtp, "pass"> & { pass?: string; provider?: "gmail" | "smtp" }, db: Db = getDb()) {
  if (by.platformRole !== "admin") throw new Error("forbidden");
  if (v.provider === "gmail") v = { ...v, host: "smtp.gmail.com", port: 465, secure: true, fromEmail: v.fromEmail || v.user };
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

/**
 * A company's own mail server, when its settings choose one and it is complete
 * (General settings → Email). Otherwise null, and the platform's server is used.
 */
export async function companySmtp(companyId: string, db: Db = getDb()): Promise<Smtp | null> {
  const { withSystem } = await import("@/db/client");
  const rows = await withSystem(
    companyId,
    (tx) => tx.select().from(s.setting).where(inArray(s.setting.key, ["settings.mail", "settings.mail.password"])),
    db,
  );
  const v = rows.find((r) => r.key === "settings.mail")?.value as { mode?: string; host?: string; port?: number; user?: string; from?: string } | undefined;
  const sealed = rows.find((r) => r.key === "settings.mail.password")?.value as string | undefined;
  if (v?.mode !== "own" || !v.host || !v.user || !sealed) return null;
  const m = /^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/.exec(v.from ?? "");
  const port = v.port ?? 587;
  return { host: v.host, port, secure: port === 465, user: v.user, pass: unseal(sealed, "company-smtp"), fromName: m?.[1]?.trim() || "", fromEmail: m?.[2]?.trim() || v.from || v.user };
}
