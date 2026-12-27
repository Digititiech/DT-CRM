/**
 * Off-server backups. The `backup` container writes a set (two databases + files) to the backups
 * volume and marks it complete with done-<stamp>; the worker encrypts each new set and puts it in
 * Google Drive, keeps the newest N there and emails the platform admins when something is wrong.
 * Files are plain `openssl enc` output, so a set can be opened with nothing but the recovery key
 * (docs/ops.md).
 */
import { createCipheriv, pbkdf2 as pbkdf2Cb, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { and, eq } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { seal, unseal } from "@/lib/crypto/seal";
import { DriveError, driveStatus, openDrive } from "@/lib/google/drive";
import { sendMail } from "@/lib/mail/mailer";
import { readPlatform, writePlatform } from "@/lib/platform/kv";

const pbkdf2 = promisify(pbkdf2Cb);
export const PBKDF2_ITER = 600_000;
const SETTINGS = "backup"; // written by the page
const STATE = "backup_state"; // written by the worker
const RETRY_MS = 30 * 60_000;
const LATE_MS = 27 * 3600_000; // a day, plus time to make it

type Settings = { on: boolean; keep: number; key: string; requestedAt?: string };
type State = { lastStamp?: string; lastAt?: string; lastBytes?: number; sets?: number; failedAt?: string; error?: string; alertedOn?: string; handledRequest?: string };

export async function backupStatus(db: Db = getDb()) {
  const [c, st] = await Promise.all([readPlatform<Settings>(SETTINGS, db), readPlatform<State>(STATE, db)]);
  return {
    on: !!c?.on,
    keep: c?.keep ?? 7,
    hasKey: !!c?.key,
    running: !!c?.requestedAt && c.requestedAt !== st?.handledRequest,
    lastAt: st?.lastAt ?? null,
    lastBytes: st?.lastBytes ?? null,
    sets: st?.sets ?? 0,
    error: st?.error ?? null,
    failedAt: st?.failedAt ?? null,
  };
}

/** 160 random bits in groups that can be copied by hand. */
const newKey = () => (randomBytes(20).toString("hex").toUpperCase().match(/.{4}/g) as string[]).join("-");

/** The recovery key, made on first use. It never changes, so older sets stay readable. */
export async function recoveryKey(db: Db = getDb()) {
  const c = await readPlatform<Settings>(SETTINGS, db);
  if (c?.key) return unseal(c.key, "backup-key");
  const key = newKey();
  await writePlatform(SETTINGS, { on: false, keep: 7, ...c, key: seal(key, "backup-key") }, db);
  return key;
}

export async function saveBackupSettings(v: { on: boolean; keep: number }, db: Db = getDb()) {
  if (!Number.isInteger(v.keep) || v.keep < 2 || v.keep > 60) throw new Error("keep");
  const c = await readPlatform<Settings>(SETTINGS, db);
  if (v.on && !c?.key) throw new Error("key");
  if (v.on && !(await driveStatus(db)).connected) throw new Error("not_connected");
  await writePlatform(SETTINGS, { ...c, on: v.on, keep: v.keep }, db);
}

export async function requestBackup(db: Db = getDb()) {
  const c = await readPlatform<Settings>(SETTINGS, db);
  if (!c?.on) throw new Error("off");
  await writePlatform(SETTINGS, { ...c, requestedAt: new Date().toISOString() }, db);
}

const sealedSize = (n: number) => 16 + (Math.floor(n / 16) + 1) * 16;

/** Same bytes as: openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -salt */
export async function* encryptStream(src: AsyncIterable<Buffer>, pass: string) {
  const salt = randomBytes(8);
  const k = await pbkdf2(pass, salt, PBKDF2_ITER, 48, "sha256");
  const c = createCipheriv("aes-256-cbc", k.subarray(0, 32), k.subarray(32));
  yield Buffer.concat([Buffer.from("Salted__"), salt]);
  for await (const b of src) {
    const out = c.update(b);
    if (out.length) yield out;
  }
  yield c.final();
}
async function* once(b: Buffer) {
  yield b;
}

const README = `DT-CRM backup
Each folder is one complete copy: dtcrm.dump and gowa.dump (databases), files.tgz (uploaded files), secrets.env (server keys).
Every file is encrypted. To open one you need the recovery key from Platform > Settings:

  openssl enc -d -aes-256-cbc -pbkdf2 -iter ${PBKDF2_ITER} -md sha256 -in dtcrm.dump.enc -out dtcrm.dump

Full restore steps: docs/ops.md in the program's repository.
`;

/** Complete sets in the backups volume, oldest first. */
async function localSets(dir: string) {
  return (await readdir(dir).catch(() => [] as string[])).flatMap((f) => /^done-(\d{8}T\d{6}Z)$/.exec(f)?.[1] ?? []).sort();
}

async function alertAdmins(st: State, db: Db, now: Date) {
  const day = now.toISOString().slice(0, 10);
  if (st.alertedOn === day) return; // one email a day
  st.alertedOn = day;
  const admins = await db.select({ email: s.user.email }).from(s.user).where(and(eq(s.user.platformRole, "admin"), eq(s.user.active, true)));
  const why: Record<string, string> = {
    reconnect: "انتهت صلاحية الربط مع Google. افتح إعدادات المنصة ← الربط، واضغط «أعد الربط».",
    not_connected: "Google Drive غير مربوط. افتح إعدادات المنصة ← الربط واربطه.",
    full: "مساحة Google Drive ممتلئة. أفرغ مساحة أو قلّل عدد النسخ المحفوظة.",
    late: "لم تُنشأ نسخة جديدة على الخادم منذ أكثر من يوم.",
  };
  const text = `${why[(st.error ?? "").split(":")[0]] ?? "تعذّر رفع النسخة إلى Google Drive، وسيعيد البرنامج المحاولة تلقائياً."}\n\nآخر نسخة ناجحة: ${st.lastAt ? st.lastAt.slice(0, 16).replace("T", " ") + " UTC" : "لا توجد"}\n${st.error ?? ""}`;
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.7">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>")}</div>`;
  for (const a of admins) await sendMail({ to: a.email, subject: "DT-CRM: النسخ الاحتياطي يحتاج انتباهك", text, html, kind: "backup" }, { db });
}

/** Worker step, every minute. Returns the stamp it uploaded, if any. */
export async function backupTick(opts: { db?: Db; dir?: string; now?: Date } = {}) {
  const db = opts.db ?? getDb();
  const dir = opts.dir ?? process.env.BACKUPS_DIR;
  const now = opts.now ?? new Date();
  const c = await readPlatform<Settings>(SETTINGS, db);
  if (!dir || !c?.on || !c.key) return null;
  const st: State = (await readPlatform<State>(STATE, db)) ?? {};
  const before = JSON.stringify(st);
  const asked = c.requestedAt && c.requestedAt !== st.handledRequest ? new Date(c.requestedAt) : null;
  const stampOf = (d: Date) => d.toISOString().replace(/[-:]|\.\d+/g, "");
  const newest = (await localSets(dir)).at(-1);

  // «انسخ الآن»: ask the backup container for a fresh set, then wait for it.
  if (asked && (!newest || newest < stampOf(asked))) {
    if (now.getTime() - asked.getTime() < 60 * 60_000) {
      await writeFile(join(dir, "run-now"), "");
      return null;
    }
    st.handledRequest = c.requestedAt; // the container never answered; the lateness check below speaks up
  }
  if (!newest || newest === st.lastStamp) {
    if (asked && newest === st.lastStamp) st.handledRequest = c.requestedAt;
    const at = newest ? Date.UTC(+newest.slice(0, 4), +newest.slice(4, 6) - 1, +newest.slice(6, 8), +newest.slice(9, 11), +newest.slice(11, 13)) : 0;
    if (now.getTime() - at > LATE_MS && st.error !== "late") {
      Object.assign(st, { error: "late", failedAt: now.toISOString() });
      await alertAdmins(st, db, now);
    }
    if (JSON.stringify(st) !== before) await writePlatform(STATE, st, db);
    return null;
  }
  if (!asked && st.failedAt && now.getTime() - new Date(st.failedAt).getTime() < RETRY_MS) return null;

  try {
    const pass = unseal(c.key, "backup-key");
    const drive = await openDrive(db);
    const root = await drive.folder("Backups");
    if (!(await drive.list(root, "README.txt")).length) await drive.upload(root, "README.txt", Buffer.byteLength(README), once(Buffer.from(README)), "text/plain");
    // Uploaded under a temporary name: a folder named by its stamp is always complete.
    for (const f of await drive.list(root)) if (f.name.startsWith("uploading-")) await drive.remove(f.id);
    const part = await drive.folder("Backups", `uploading-${newest}`);
    let bytes = 0;
    for (const [local, name] of [[`dtcrm-${newest}.dump`, "dtcrm.dump.enc"], [`gowa-${newest}.dump`, "gowa.dump.enc"], [`files-${newest}.tgz`, "files.tgz.enc"]]) {
      const size = sealedSize((await stat(join(dir, local))).size);
      await drive.upload(part, name, size, encryptStream(createReadStream(join(dir, local)), pass));
      bytes += size;
    }
    // Saved passwords and two-step sign-in in the database are sealed with this key.
    const env = Buffer.from(`BETTER_AUTH_SECRET=${process.env.BETTER_AUTH_SECRET ?? ""}\n`);
    await drive.upload(part, "secrets.env.enc", sealedSize(env.length), encryptStream(once(env), pass));
    await drive.rename(part, newest);
    const sets = (await drive.list(root)).filter((f) => /^\d{8}T\d{6}Z$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name));
    for (const old of sets.slice(c.keep)) await drive.remove(old.id);
    await writePlatform(STATE, { lastStamp: newest, lastAt: now.toISOString(), lastBytes: bytes, sets: Math.min(sets.length, c.keep), handledRequest: c.requestedAt } satisfies State, db);
    return newest;
  } catch (e) {
    Object.assign(st, { error: e instanceof DriveError ? e.message : `google: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300), failedAt: now.toISOString(), handledRequest: c.requestedAt });
    await alertAdmins(st, db, now);
    await writePlatform(STATE, st, db);
    return null;
  }
}
