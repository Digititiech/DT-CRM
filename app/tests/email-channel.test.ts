import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { ownerDb, resetData, CO, appDb } from "./helpers";
import * as s from "../src/db/schema";
import { getPool } from "../src/db/client";
import { newPartOf, pollEmailAccount, saveEmailAccount, setMailServerForTests, type MailServer } from "../src/lib/email/service";
import { sendInConversation } from "../src/lib/inbox/service";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;

const raw = (o: { from: string; subject: string; id: string; text: string; inReplyTo?: string }) =>
  Buffer.from(
    [`From: ${o.from}`, `To: support@dtcrm.test`, `Subject: ${o.subject}`, `Message-ID: <${o.id}>`, o.inReplyTo ? `In-Reply-To: <${o.inReplyTo}>` : "", `Date: ${new Date().toUTCString()}`, `Content-Type: text/plain; charset=utf-8`, ``, o.text]
      .filter((l, i) => l !== "" || i > 5)
      .join("\r\n"),
  );

let inbox: { uid: number; raw: Buffer }[] = [];
const sent: Record<string, unknown>[] = [];
const fake: MailServer = {
  async verify() {},
  async fetchNew(_cfg, after) {
    const messages = inbox.filter((m) => m.uid > after);
    return { uidValidity: 7, lastUid: Math.max(after, ...messages.map((m) => m.uid)), messages };
  },
  async send(_cfg, mail) {
    sent.push(mail as Record<string, unknown>);
    return { messageId: `<out-${sent.length}@dtcrm.test>` };
  },
};

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_SECRET ??= "test-secret-long-enough-123";
  setMailServerForTests(fake);
  inbox = [];
  sent.length = 0;
  await resetData(owner.pool);
  await owner.pool.query(`UPDATE company SET is_operator = true WHERE id = $1`, [CO]);
  await owner.db.insert(s.user).values({ id: "boss", name: "boss", email: "b@x.test", role: "admin" });
});
afterAll(async () => {
  setMailServerForTests(null);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

const cfg = { address: "Support@dtcrm.test", fromName: "DT-CRM", imapHost: "imap.x", imapPort: 993, smtpHost: "smtp.x", smtpPort: 465, username: "", pass: "secret-pass" };

describe("email channel", () => {
  it("only the platform CRM may add an email account", async () => {
    await owner.pool.query(`UPDATE company SET is_operator = false WHERE id = $1`, [CO]);
    await expect(saveEmailAccount(admin, cfg, app.db)).rejects.toThrow(/platform CRM/);
  });

  it("new mail becomes a customer chat; a reply goes back in the same thread", async () => {
    const numberId = await saveEmailAccount(admin, cfg, app.db);
    inbox = [{ uid: 1, raw: raw({ from: "Sara Ali <sara@client.test>", subject: "طلب عرض سعر", id: "a1@client.test", text: "مرحبا، أريد عرض سعر\n\nOn Mon, someone wrote:\n> old" }) }];
    expect(await pollEmailAccount(CO, numberId, app.db)).toBe(1);
    expect(await pollEmailAccount(CO, numberId, app.db)).toBe(0); // read once
    const [c] = (await owner.pool.query(`SELECT id, name, email, phone, dnd FROM contact`)).rows;
    expect(c).toMatchObject({ name: "Sara Ali", email: "sara@client.test", phone: "email:sara@client.test", dnd: true });
    const [conv] = (await owner.pool.query(`SELECT id, unread_count FROM conversation`)).rows;
    expect(conv.unread_count).toBe(1);
    expect((await owner.pool.query(`SELECT body, email_subject FROM message`)).rows).toEqual([{ body: "مرحبا، أريد عرض سعر", email_subject: "طلب عرض سعر" }]);

    await sendInConversation(admin, conv.id, { kind: "text", text: "أهلاً سارة، العرض مرفق" });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: `"Sara Ali" <sara@client.test>`, subject: "Re: طلب عرض سعر", inReplyTo: "<a1@client.test>", text: "أهلاً سارة، العرض مرفق" });
    expect((await owner.pool.query(`SELECT status FROM message WHERE direction = 'out'`)).rows).toEqual([{ status: "sent" }]);

    // Her next email (same address) lands in the same chat.
    inbox.push({ uid: 2, raw: raw({ from: "sara@client.test", subject: "Re: طلب عرض سعر", id: "a2@client.test", inReplyTo: "out-1@dtcrm.test", text: "شكراً" }) });
    expect(await pollEmailAccount(CO, numberId, app.db)).toBe(1);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM conversation`)).rows[0].n).toBe(1);
    expect((await owner.pool.query(`SELECT count(*)::int n FROM contact`)).rows[0].n).toBe(1);
  });

  it("an email from an existing customer goes to their record", async () => {
    await owner.db.insert(s.contact).values({ phone: "971501112233", name: "Known", email: "known@client.test" });
    const numberId = await saveEmailAccount(admin, cfg, app.db);
    inbox = [{ uid: 5, raw: raw({ from: "KNOWN@client.test", subject: "Hi", id: "k1@client.test", text: "hello" }) }];
    await pollEmailAccount(CO, numberId, app.db);
    expect((await owner.pool.query(`SELECT phone FROM contact`)).rows).toEqual([{ phone: "971501112233" }]);
  });

  it("keeps only the new part of a reply", () => {
    expect(newPartOf("Thanks!\n\n-----Original Message-----\nFrom: x")).toBe("Thanks!");
    expect(newPartOf("تمام\n\nفي الإثنين، كتب أحمد:\n> سابق")).toBe("تمام");
    expect(newPartOf("plain text")).toBe("plain text");
  });
});
