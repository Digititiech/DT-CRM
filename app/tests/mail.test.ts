import { describe, it, expect, afterAll, beforeEach, beforeAll } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { getPool } from "../src/db/client";
import { setTestTransport } from "../src/lib/mail/mailer";
import { getSmtp, getSmtpPublic, saveSmtp } from "../src/lib/mail/settings";
import { checkLink, issueLink, requestReset, sendInvite, useLink } from "../src/lib/mail/password-links";
import { createUser, resetPassword } from "../src/lib/admin/users";
import { createCompany } from "../src/lib/platform/companies";

const app = appDb();
const owner = ownerDb();
const sent: { to: string; subject: string; text: string; html: string }[] = [];
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const padmin = { id: "padmin", platformRole: "admin" as const };
const linkIn = (text: string) => /\/password\/([A-Za-z0-9_-]+)/.exec(text)![1];

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
  process.env.BETTER_AUTH_URL = "https://crm.test";
  process.env.DATABASE_URL = app.pool.options.connectionString;
});
beforeEach(async () => {
  sent.length = 0;
  setTestTransport({ sendMail: async (m) => void sent.push(m) });
  await resetData(owner.pool);
  await owner.pool.query(`DELETE FROM platform_setting; DELETE FROM mail_log`);
  await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ('boss','Boss','boss@x.test','admin',$1)`, [CO]);
  await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id, active, locale) VALUES ('imp','Imp','imp@x.test','agent',$1,false,'ar')`, [CO]);
  await owner.pool.query(`INSERT INTO "user" (id, name, email, platform_role) VALUES ('padmin','P','p@x.test','admin')`);
});
afterAll(async () => {
  setTestTransport(null);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("mail settings", () => {
  it("stores the SMTP password sealed and never returns it to the page", async () => {
    await saveSmtp(padmin, { host: "smtp.gmail.com", port: 465, secure: true, user: "a@gmail.com", pass: "abcd efgh ijkl mnop", fromName: "DT", fromEmail: "a@gmail.com" }, app.db);
    const raw = await owner.pool.query(`SELECT value::text v FROM platform_setting WHERE key='smtp'`);
    expect(raw.rows[0].v).not.toContain("abcdefghijklmnop");
    expect((await getSmtp(app.db))!.pass).toBe("abcdefghijklmnop"); // spaces from Google's display removed
    expect(await getSmtpPublic(app.db)).not.toHaveProperty("pass");
    await saveSmtp(padmin, { host: "smtp.gmail.com", port: 587, secure: false, user: "a@gmail.com", fromName: "DT", fromEmail: "a@gmail.com" }, app.db);
    expect((await getSmtp(app.db))!.pass).toBe("abcdefghijklmnop"); // empty keeps the saved one
    await expect(saveSmtp({ id: "s", platformRole: "staff" }, { host: "h", port: 1, secure: true, user: "u@x.y", fromName: "", fromEmail: "" }, app.db)).rejects.toThrow(/forbidden/);
  });
});

describe("invite links", () => {
  it("an imported employee gets an Arabic invite, sets a password once, and is switched on", async () => {
    expect(await sendInvite("imp", app.db)).toBe("sent");
    expect(sent[0].to).toBe("imp@x.test");
    expect(sent[0].html).toContain('dir="rtl"');
    const token = linkIn(sent[0].text);
    expect(await checkLink(token, app.db)).toMatchObject({ purpose: "invite", email: "imp@x.test" });
    await useLink(token, "my-new-password-1", app.db);
    const u = await owner.pool.query(`SELECT active FROM "user" WHERE id='imp'`);
    expect(u.rows[0].active).toBe(true);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM account WHERE user_id='imp'`)).rows[0].n).toBe(1);
    expect(sent.at(-1)!.subject).toBe("تم تغيير كلمة المرور");
    await expect(useLink(token, "again-password-22", app.db)).rejects.toThrow(/already used/);
  });

  it("only the token's hash is stored, and a new link cancels the old one", async () => {
    const a = await issueLink("imp", "invite", app.db);
    const rows = await owner.pool.query(`SELECT token_hash FROM password_token`);
    expect(rows.rows[0].token_hash).not.toBe(a.token);
    await issueLink("imp", "invite", app.db);
    expect(await checkLink(a.token, app.db)).toBeNull();
  });

  it("expired links don't work", async () => {
    const a = await issueLink("imp", "reset", app.db);
    await owner.pool.query(`UPDATE password_token SET expires_at = now() - interval '1 minute'`);
    expect(await checkLink(a.token, app.db)).toBeNull();
    await expect(useLink(a.token, "my-new-password-1", app.db)).rejects.toThrow(/expired/);
  });
});

describe("forgot password", () => {
  it("sends a link to active accounts only, says nothing about others, and limits repeats", async () => {
    await requestReset("nobody@x.test", app.db);
    await requestReset("imp@x.test", app.db); // inactive (imported): admins invite them instead
    expect(sent).toHaveLength(0);
    await requestReset("BOSS@x.test", app.db);
    await requestReset("boss@x.test", app.db);
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toBe("إعادة تعيين كلمة المرور");
  });
});

describe("admin flows send emails", () => {
  it("adding an employee without a password sends an invite; they stay off until they use it", async () => {
    const id = await createUser(admin, { name: "New", email: "new@x.test", role: "agent" });
    expect(sent.map((m) => m.to)).toEqual(["new@x.test"]);
    expect((await owner.pool.query(`SELECT active FROM "user" WHERE id=$1`, [id])).rows[0].active).toBe(false);
  });

  it("an admin password change tells the employee", async () => {
    await resetPassword(admin, "imp", "set-by-admin-123");
    expect(sent.map((m) => m.to)).toEqual(["imp@x.test"]);
  });

  it("a new company's owner gets an invite email", async () => {
    await createCompany(padmin, { name: "Acme", slug: "acme", owner: { name: "Own", email: "own@acme.test", password: "" } }, app.db);
    expect(sent.map((m) => m.to)).toEqual(["own@acme.test"]);
    expect(sent[0].subject).toContain("Acme");
    await createCompany(padmin, { name: "Beta", slug: "beta", owner: { name: "B", email: "b@beta.test", password: "Temp-Secret-987" } }, app.db);
    expect(sent.at(-1)!.text + sent.at(-1)!.html).not.toContain("Temp-Secret-987"); // passwords never go by email
  });

  it("without a mail server, an invite-only company or employee is refused instead of being stuck", async () => {
    setTestTransport(null);
    await expect(createCompany(padmin, { name: "NoMail", slug: "nomail", owner: { name: "O", email: "o@n.test", password: "" } }, app.db)).rejects.toThrow(/mail server/);
    await expect(createUser(admin, { name: "X", email: "x@x.test", role: "agent" })).rejects.toThrow(/email/);
  });
});
