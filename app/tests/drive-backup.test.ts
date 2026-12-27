import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { appDb, ownerDb, resetData } from "./helpers";
import { backupStatus, backupTick, recoveryKey, requestBackup, saveBackupSettings } from "../src/lib/backup/service";
import { driveAuthUrl, driveStatus, finishDriveConnect, saveDriveClient, setDriveFetchForTests } from "../src/lib/google/drive";
import { setTestTransport } from "../src/lib/mail/mailer";

const owner = ownerDb();
const app = appDb();
const CLIENT = "123-abc.apps.googleusercontent.com";
const SCOPE = "openid email https://www.googleapis.com/auth/drive.file";
type F = { id: string; name: string; parent: string; data: Buffer; folder: boolean };

/** Enough of Google to store files: folders, chunked uploads, rename, delete. */
function fakeGoogle(o: { scope?: string } = {}) {
  const files = new Map<string, F>();
  const uploads = new Map<string, F & { size: number }>();
  const st = { grant: true, full: false, flaky: 0, corrupt: false };
  let n = 0;
  const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers });
  const f: typeof fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const m = init.method ?? "GET";
    if (url.host === "oauth2.googleapis.com") {
      const b = new URLSearchParams(String(init.body));
      if (b.get("grant_type") === "refresh_token") return st.grant ? json({ access_token: "at" }) : json({ error: "invalid_grant" }, 400);
      return json({ access_token: "at", refresh_token: "rt-secret", scope: o.scope ?? SCOPE, id_token: `x.${Buffer.from('{"email":"owner@x.test"}').toString("base64url")}.x` });
    }
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer at");
    if (st.flaky > 0) return st.flaky--, new Response("busy", { status: 503 });
    if (url.pathname.startsWith("/upload/")) {
      if (st.full) return json({ error: { errors: [{ reason: "storageQuotaExceeded" }] } }, 403);
      const meta = JSON.parse(String(init.body));
      const id = `f${++n}`;
      uploads.set(id, { id, name: meta.name, parent: meta.parents[0], data: Buffer.alloc(0), folder: false, size: Number((init.headers as Record<string, string>)["x-upload-content-length"]) });
      return json({}, 200, { location: `https://www.googleapis.com/session/${id}` });
    }
    if (url.pathname.startsWith("/session/")) {
      const u = uploads.get(url.pathname.split("/")[2])!;
      u.data = Buffer.concat([u.data, Buffer.from(init.body as Uint8Array)]);
      if (u.data.length < u.size) return new Response(null, { status: 308 });
      files.set(u.id, u);
      return json({ id: u.id, md5Checksum: st.corrupt ? "bad" : createHash("md5").update(u.data).digest("hex") });
    }
    if (m === "POST") {
      const b = JSON.parse(String(init.body));
      const id = `d${++n}`;
      files.set(id, { id, name: b.name, parent: b.parents?.[0] ?? "root", data: Buffer.alloc(0), folder: true });
      return json({ id });
    }
    const id = url.pathname.split("/").pop()!;
    if (m === "PATCH") return (files.get(id)!.name = JSON.parse(String(init.body)).name), json({ id });
    if (m === "DELETE") {
      for (const x of files.values()) if (x.parent === id) files.delete(x.id);
      return files.delete(id), new Response(null, { status: 204 });
    }
    const q = url.searchParams.get("q")!;
    const parent = /'([^']+)' in parents/.exec(q)![1];
    const name = /name = '([^']+)'/.exec(q)?.[1];
    return json({ files: [...files.values()].filter((x) => x.parent === parent && (!name || x.name === name)) });
  };
  const find = (...path: string[]) => {
    let p = "root";
    let hit: F | undefined;
    for (const name of path) {
      hit = [...files.values()].find((x) => x.parent === p && x.name === name);
      if (!hit) return undefined;
      p = hit.id;
    }
    return hit;
  };
  const names = () => { const b = find("DT-CRM", "Backups"); return [...files.values()].filter((x) => x.parent === b?.id && x.folder).map((x) => x.name).sort(); };
  return { f, st, find, names };
}

let dir: string;
const makeSet = (stamp: string, files = randomBytes(1000)) => {
  writeFileSync(join(dir, `dtcrm-${stamp}.dump`), `db ${stamp}`);
  writeFileSync(join(dir, `gowa-${stamp}.dump`), "0123456789abcdef"); // exactly one cipher block
  writeFileSync(join(dir, `files-${stamp}.tgz`), files);
  writeFileSync(join(dir, `done-${stamp}`), "");
  return files;
};
const mails: { to: string; text: string }[] = [];
async function connect(g: ReturnType<typeof fakeGoogle>) {
  setDriveFetchForTests(g.f);
  await saveDriveClient({ clientId: CLIENT, secret: "client-secret-value" }, app.db);
  await finishDriveConnect("code", "https://x.test/cb", app.db);
}

beforeEach(async () => {
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
  process.env.DATABASE_URL = app.pool.options.connectionString;
  dir = mkdtempSync(join(tmpdir(), "bk-"));
  mails.length = 0;
  setTestTransport({ sendMail: async (m) => mails.push(m) });
  await resetData(owner.pool);
  await owner.pool.query(`DELETE FROM platform_setting WHERE key IN ('google_drive','backup','backup_state')`);
  await owner.pool.query(`INSERT INTO "user" (id, name, email, platform_role, company_id) VALUES ('p','P','boss@x.test','admin',NULL)`);
});
afterAll(async () => {
  setDriveFetchForTests(null);
  setTestTransport(null);
  await owner.pool.query(`DELETE FROM platform_setting WHERE key IN ('google_drive','backup','backup_state')`);
  await owner.pool.end();
  await app.pool.end();
});

describe("google drive connection", () => {
  it("keeps secrets sealed, asks only for its own files, and refuses a sign-in without the permission", async () => {
    await expect(saveDriveClient({ clientId: "nope", secret: "x" }, app.db)).rejects.toThrow("clientId");
    await connect(fakeGoogle());
    const raw = JSON.stringify((await owner.pool.query(`SELECT value FROM platform_setting WHERE key='google_drive'`)).rows);
    expect(raw).not.toMatch(/client-secret-value|rt-secret/);
    expect(await driveStatus(app.db)).toMatchObject({ connected: true, email: "owner@x.test", broken: false });
    const u = new URL(await driveAuthUrl("https://x.test/cb", "st", app.db));
    expect(u.searchParams.get("scope")).toBe(SCOPE);
    await saveDriveClient({ clientId: CLIENT, secret: "" }, app.db); // blank keeps the secret and the sign-in
    expect((await driveStatus(app.db)).connected).toBe(true);
    setDriveFetchForTests(fakeGoogle({ scope: "openid email" }).f);
    await expect(finishDriveConnect("code", "https://x.test/cb", app.db)).rejects.toThrow("permission_missing");
  });
});

describe("backups to drive", () => {
  it("uploads each set once, readable with openssl and the recovery key alone, and keeps the newest N", async () => {
    const g = fakeGoogle();
    await connect(g);
    const now = new Date("2026-12-28T10:00:00Z");
    const tick = () => backupTick({ db: app.db, dir, now });
    makeSet("20261228T090000Z");
    expect(await tick()).toBeNull(); // off until the admin turns it on
    await expect(saveBackupSettings({ on: true, keep: 2 }, app.db)).rejects.toThrow("key");
    const key = await recoveryKey(app.db);
    expect(await recoveryKey(app.db)).toBe(key);
    await saveBackupSettings({ on: true, keep: 2 }, app.db);
    g.st.flaky = 2;
    expect(await tick()).toBe("20261228T090000Z");
    expect(await tick()).toBeNull();

    const big = makeSet("20261228T091000Z", randomBytes(17 * 1024 * 1024)); // more than one upload piece
    expect(await tick()).toBe("20261228T091000Z");
    const open = (name: string) => {
      const enc = join(dir, "x.enc");
      writeFileSync(enc, g.find("DT-CRM", "Backups", "20261228T091000Z", name)!.data);
      execFileSync("openssl", ["enc", "-d", "-aes-256-cbc", "-pbkdf2", "-iter", "600000", "-md", "sha256", "-in", enc, "-out", join(dir, "x"), "-pass", `pass:${key}`]);
      return readFileSync(join(dir, "x"));
    };
    expect(open("dtcrm.dump.enc").toString()).toBe("db 20261228T091000Z");
    expect(open("gowa.dump.enc").toString()).toBe("0123456789abcdef");
    expect(open("files.tgz.enc").equals(big)).toBe(true);
    expect(open("secrets.env.enc").toString()).toContain("test-secret-0123456789abcdef");

    makeSet("20261228T092000Z");
    await tick();
    expect(g.names()).toEqual(["20261228T091000Z", "20261228T092000Z"]);
    expect(await backupStatus(app.db)).toMatchObject({ sets: 2, error: null });
    expect(mails).toEqual([]);
  }, 60_000);

  it("a failure is shown, emailed once a day, retried, and leaves no half copy under a real name", async () => {
    const g = fakeGoogle();
    await connect(g);
    await recoveryKey(app.db);
    await saveBackupSettings({ on: true, keep: 3 }, app.db);
    makeSet("20261228T090000Z");
    const at = (m: number) => backupTick({ db: app.db, dir, now: new Date(Date.UTC(2026, 11, 28, 10, m)) });
    g.st.corrupt = true;
    expect(await at(0)).toBeNull();
    expect((await backupStatus(app.db)).error).toContain("stored bytes differ");
    expect(g.names().every((x) => x.startsWith("uploading-"))).toBe(true);
    g.st.corrupt = false;
    g.st.grant = false;
    expect(await at(5)).toBeNull(); // waits half an hour
    expect(await at(31)).toBeNull();
    expect(await driveStatus(app.db)).toMatchObject({ broken: true });
    expect((await backupStatus(app.db)).error).toBe("reconnect: invalid_grant");
    expect(mails.map((m) => m.to)).toEqual(["boss@x.test"]);
    g.st.grant = true;
    expect(await at(62)).toBe("20261228T090000Z");
    expect(g.names()).toEqual(["20261228T090000Z"]);
    expect(await backupStatus(app.db)).toMatchObject({ error: null, sets: 1 });
    expect((await driveStatus(app.db)).broken).toBe(false);
  });

  it("«back up now» asks the server for a fresh set; no set for over a day raises the alarm", async () => {
    const g = fakeGoogle();
    await connect(g);
    await recoveryKey(app.db);
    await saveBackupSettings({ on: true, keep: 3 }, app.db);
    makeSet("20201228T090000Z");
    const now = new Date();
    await backupTick({ db: app.db, dir, now });
    await requestBackup(app.db);
    expect((await backupStatus(app.db)).running).toBe(true);
    await backupTick({ db: app.db, dir, now: new Date() });
    expect(existsSync(join(dir, "run-now"))).toBe(true);
    const fresh = new Date(Date.now() + 5000).toISOString().replace(/[-:]|\.\d+/g, "");
    makeSet(fresh);
    expect(await backupTick({ db: app.db, dir, now: new Date() })).toBe(fresh);
    expect((await backupStatus(app.db)).running).toBe(false);
    await backupTick({ db: app.db, dir, now: new Date(Date.now() + 28 * 3600_000) });
    expect((await backupStatus(app.db)).error).toBe("late");
    expect(mails).toHaveLength(1);
  });
});
