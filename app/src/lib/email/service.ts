/**
 * Email as an inbox channel (owner, 2026-12-27; platform CRM only for now).
 *
 * An email account is a whatsapp_number row with type "email", so its chats use the
 * same conversations, visibility, employee assignment and "send from" as numbers.
 * Its server settings live in email_account. The worker reads new mail over IMAP
 * (pollEmailAccount); replies from the inbox go out over SMTP (sendEmailMessage),
 * threaded with In-Reply-To / References so they land in the customer's thread.
 */
import { contactByPhone } from "@/lib/contacts/lookup";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser, type ParsedMail } from "mailparser";
import { getDb, withActor, withSystem, type Actor, type Db, type Tx } from "@/db/client";
import * as s from "@/db/schema";
import { seal, unseal } from "@/lib/crypto/seal";
import { loadFile, saveFile } from "@/lib/files/store";
import MailComposer from "nodemailer/lib/mail-composer";

const audit = (tx: Tx, actor: Actor, action: string, entity: string, entityId: string, data: Record<string, unknown>) =>
  tx.insert(s.auditLog).values({ actorUserId: actor.kind === "user" ? actor.userId : null, entity, entityId, action, data });

export type EmailConfig = {
  address: string;
  fromName: string;
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
  username: string;
  pass: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** On the first read, mail older than this is left out (only new conversations matter). */
const FIRST_READ_DAYS = 7;
const PER_POLL = 50;

/* ---------- test seams ---------- */

export type MailServer = {
  /** New messages after `afterUid` (raw RFC 822), and the mailbox identity. */
  fetchNew(cfg: EmailConfig, afterUid: number, uidValidity: number | null, firstSince: Date): Promise<{ uidValidity: number; lastUid: number; messages: { uid: number; raw: Buffer }[] }>;
  send(cfg: EmailConfig, mail: nodemailer.SendMailOptions): Promise<{ messageId: string }>;
  verify(cfg: EmailConfig): Promise<void>;
};

const realServer: MailServer = {
  async fetchNew(cfg, afterUid, uidValidity, firstSince) {
    const client = new ImapFlow({ host: cfg.imapHost, port: cfg.imapPort, secure: cfg.imapPort === 993, auth: { user: cfg.username, pass: cfg.pass }, logger: false });
    await client.connect();
    try {
      const lock = await client.getMailboxLock("INBOX");
      try {
        const mb = client.mailbox;
        if (!mb) throw new Error("INBOX not available");
        const validity = Number(mb.uidValidity);
        let after = afterUid;
        if (uidValidity !== validity) {
          // First read (or the server renumbered the mailbox): start from the last few days.
          const recent = (await client.search({ since: firstSince }, { uid: true })) || [];
          after = recent.length ? Math.min(...recent) - 1 : Number(mb.uidNext) - 1;
        }
        const messages: { uid: number; raw: Buffer }[] = [];
        if (Number(mb.uidNext) - 1 > after) {
          for await (const m of client.fetch(`${after + 1}:*`, { uid: true, source: true }, { uid: true })) {
            if (m.uid <= after || !m.source) continue;
            messages.push({ uid: m.uid, raw: m.source });
            if (messages.length >= PER_POLL) break;
          }
        }
        const lastUid = messages.length ? Math.max(...messages.map((m) => m.uid)) : Math.max(after, 0);
        return { uidValidity: validity, lastUid, messages };
      } finally {
        lock.release();
      }
    } finally {
      await client.logout().catch(() => {});
    }
  },
  async send(cfg, mail) {
    const t = nodemailer.createTransport({ host: cfg.smtpHost, port: cfg.smtpPort, secure: cfg.smtpPort === 465, auth: { user: cfg.username, pass: cfg.pass } });
    const info = await t.sendMail(mail);
    // A copy in "Sent", so the mailbox shows the reply too (best effort).
    try {
      const raw = await new Promise<Buffer>((res, rej) => new MailComposer({ ...mail, messageId: info.messageId }).compile().build((e, b) => (e ? rej(e) : res(b))));
      const c = new ImapFlow({ host: cfg.imapHost, port: cfg.imapPort, secure: cfg.imapPort === 993, auth: { user: cfg.username, pass: cfg.pass }, logger: false });
      await c.connect();
      const boxes = await c.list();
      const sent = boxes.find((b) => b.specialUse === "\\Sent")?.path ?? boxes.find((b) => /^(INBOX\.)?sent/i.test(b.path))?.path;
      if (sent) await c.append(sent, raw, ["\\Seen"]);
      await c.logout();
    } catch {
      /* the reply went out; the Sent copy is only a convenience */
    }
    return { messageId: info.messageId };
  },
  async verify(cfg) {
    const c = new ImapFlow({ host: cfg.imapHost, port: cfg.imapPort, secure: cfg.imapPort === 993, auth: { user: cfg.username, pass: cfg.pass }, logger: false });
    await c.connect();
    await c.logout();
    const t = nodemailer.createTransport({ host: cfg.smtpHost, port: cfg.smtpPort, secure: cfg.smtpPort === 465, auth: { user: cfg.username, pass: cfg.pass } });
    await t.verify();
  },
};

let server: MailServer = realServer;
export function setMailServerForTests(m: MailServer | null) {
  server = m ?? realServer;
}

/* ---------- who may use it ---------- */

/** Email accounts exist only in the platform's own CRM for now (owner, 2026-12-27). */
export async function emailAllowed(companyId: string, db: Db = getDb()) {
  const [c] = await db.select({ op: s.company.isOperator }).from(s.company).where(eq(s.company.id, companyId));
  return !!c?.op;
}

function requireAdmin(actor: Actor) {
  if (actor.kind !== "user" || actor.role !== "admin") throw new Error("forbidden");
}

function clean(v: EmailConfig, passRequired: boolean): EmailConfig {
  const address = v.address.trim().toLowerCase();
  if (!EMAIL_RE.test(address)) throw new Error("bad email address");
  const imapHost = v.imapHost.trim(), smtpHost = v.smtpHost.trim();
  if (!imapHost || !smtpHost) throw new Error("server names are required");
  for (const p of [v.imapPort, v.smtpPort]) if (!Number.isInteger(p) || p < 1 || p > 65535) throw new Error("bad port");
  const pass = v.pass ?? "";
  if (passRequired && !pass) throw new Error("password is required");
  return { address, fromName: v.fromName.trim(), imapHost, imapPort: v.imapPort, smtpHost, smtpPort: v.smtpPort, username: v.username.trim() || address, pass };
}

/* ---------- accounts ---------- */

export async function listEmailAccounts(actor: Actor) {
  return withActor(actor, (tx) =>
    tx
      .select({
        numberId: s.emailAccount.numberId,
        address: s.emailAccount.address,
        fromName: s.emailAccount.fromName,
        imapHost: s.emailAccount.imapHost,
        imapPort: s.emailAccount.imapPort,
        smtpHost: s.emailAccount.smtpHost,
        smtpPort: s.emailAccount.smtpPort,
        username: s.emailAccount.username,
        lastCheckAt: s.emailAccount.lastCheckAt,
        lastError: s.emailAccount.lastError,
        label: s.whatsappNumber.label,
        ownerUserId: s.whatsappNumber.ownerUserId,
        status: s.whatsappNumber.status,
      })
      .from(s.emailAccount)
      .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.emailAccount.numberId))
      .orderBy(s.emailAccount.address),
  );
}

/** Connects to both servers with the given settings; throws a readable error. */
export async function testEmailConfig(v: EmailConfig) {
  try {
    await server.verify(v);
  } catch (e) {
    throw new Error(`تعذّر الاتصال: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
  }
}

/** Adds or updates an account (admins of the platform CRM). Blank password keeps the saved one. */
export async function saveEmailAccount(actor: Actor, v: EmailConfig & { numberId?: string | null; label?: string; ownerUserId?: string | null; handlers?: string[] }, db: Db = getDb()) {
  requireAdmin(actor);
  if (!(await emailAllowed(actor.companyId, db))) throw new Error("email accounts are only available in the platform CRM");
  const cfg = clean(v, !v.numberId);
  let pass = cfg.pass;
  if (!pass && v.numberId) {
    const [row] = await withActor(actor, (tx) => tx.select({ p: s.emailAccount.passSealed }).from(s.emailAccount).where(eq(s.emailAccount.numberId, v.numberId!)), db);
    if (!row) throw new Error("account not found");
    pass = unseal(row.p, "email-account");
  }
  await testEmailConfig({ ...cfg, pass });
  return withActor(
    actor,
    async (tx) => {
      const values = {
        address: cfg.address,
        fromName: cfg.fromName,
        imapHost: cfg.imapHost,
        imapPort: cfg.imapPort,
        smtpHost: cfg.smtpHost,
        smtpPort: cfg.smtpPort,
        username: cfg.username,
        passSealed: seal(pass, "email-account"),
        lastError: null,
      };
      if (v.numberId) {
        await tx.update(s.whatsappNumber).set({ label: v.label?.trim() || cfg.address, ownerUserId: v.ownerUserId || null, status: "connected", lastStatusAt: new Date() }).where(and(eq(s.whatsappNumber.id, v.numberId), eq(s.whatsappNumber.type, "email")));
        await tx.update(s.emailAccount).set(values).where(eq(s.emailAccount.numberId, v.numberId));
        if (v.handlers) {
          await tx.delete(s.numberHandler).where(eq(s.numberHandler.numberId, v.numberId));
          if (v.handlers.length) await tx.insert(s.numberHandler).values(v.handlers.map((userId) => ({ numberId: v.numberId!, userId })));
        }
        await audit(tx, actor, "email.update", "email_account", v.numberId, { address: cfg.address });
        return v.numberId;
      }
      const [n] = await tx
        .insert(s.whatsappNumber)
        .values({ label: v.label?.trim() || cfg.address, type: "email", ownerUserId: v.ownerUserId || null, status: "connected", lastStatusAt: new Date() })
        .returning({ id: s.whatsappNumber.id });
      await tx.insert(s.emailAccount).values({ numberId: n.id, ...values });
      if (v.handlers?.length) await tx.insert(s.numberHandler).values(v.handlers.map((userId) => ({ numberId: n.id, userId })));
      await audit(tx, actor, "email.create", "email_account", n.id, { address: cfg.address });
      return n.id;
    },
    db,
  );
}

/** Removes an account. Its chats stay with the customers (moved to the history record like a deleted number). */
export async function deleteEmailAccount(actor: Actor, numberId: string, db: Db = getDb()) {
  requireAdmin(actor);
  await withActor(
    actor,
    async (tx) => {
      const [n] = await tx.select({ id: s.whatsappNumber.id }).from(s.whatsappNumber).where(and(eq(s.whatsappNumber.id, numberId), eq(s.whatsappNumber.type, "email")));
      if (!n) throw new Error("account not found");
      await tx.execute(sql`SELECT app.fold_number(${numberId}::uuid)`);
      await audit(tx, actor, "email.delete", "email_account", numberId, {});
    },
    db,
  );
}

async function configOf(tx: Tx, numberId: string): Promise<(EmailConfig & { uidValidity: number | null; lastUid: number; ownerUserId: string | null }) | null> {
  const [a] = await tx
    .select({ a: s.emailAccount, ownerUserId: s.whatsappNumber.ownerUserId })
    .from(s.emailAccount)
    .innerJoin(s.whatsappNumber, eq(s.whatsappNumber.id, s.emailAccount.numberId))
    .where(eq(s.emailAccount.numberId, numberId));
  if (!a) return null;
  const x = a.a;
  return {
    address: x.address,
    fromName: x.fromName,
    imapHost: x.imapHost,
    imapPort: x.imapPort,
    smtpHost: x.smtpHost,
    smtpPort: x.smtpPort,
    username: x.username,
    pass: unseal(x.passSealed, "email-account"),
    uidValidity: x.uidValidity,
    lastUid: x.lastUid,
    ownerUserId: a.ownerUserId,
  };
}

/* ---------- incoming ---------- */

/** The new part of a reply: drops the quoted history most mail apps add below it. */
export function newPartOf(text: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const cut = lines.findIndex(
    (l, i) =>
      /^On .+wrote:\s*$/i.test(l) ||
      /^في .+كتب.*:\s*$/.test(l) ||
      /^-{2,}\s*(Original Message|الرسالة الأصلية)/i.test(l) ||
      /^_{5,}\s*$/.test(l) ||
      (/^From:\s/i.test(l) && i > 0 && /^\s*$/.test(lines[i - 1] ?? "")) ||
      (l.startsWith(">") && lines.slice(i).every((r) => r.startsWith(">") || !r.trim())),
  );
  return (cut > 0 ? lines.slice(0, cut) : lines).join("\n").trim().slice(0, 20000);
}

const kindOf = (mime: string) => (mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : mime.startsWith("audio/") ? "audio" : "document");

/** Stores one parsed email in the account's chats. Returns false for a duplicate or our own mail. */
export async function storeIncomingEmail(tx: Tx, numberId: string, accountAddress: string, ownerUserId: string | null, mail: ParsedMail) {
  const from = mail.from?.value?.[0];
  const addr = from?.address?.trim().toLowerCase();
  if (!addr || addr === accountAddress) return false;
  const mid = (mail.messageId ?? `${addr}:${mail.date?.getTime() ?? Date.now()}:${(mail.subject ?? "").slice(0, 40)}`).trim();
  const [dup] = await tx.select({ id: s.message.id }).from(s.message).where(eq(s.message.externalId, `email:${mid}`));
  if (dup) return false;

  let [contact] = await tx.select().from(s.contact).where(sql`lower(${s.contact.email}) = ${addr} AND NOT ${s.contact.isGroup}`).orderBy(desc(s.contact.lastActivityAt)).limit(1);
  let peer = "";
  if (!contact) {
    const other = await contactByPhone(tx, `email:${addr}`);
    if (other) [contact, peer] = [other.contact, other.peer];
  }
  if (!contact) {
    // A new person: a customer record that is reached by email (its "phone" can never be dialled).
    [contact] = await tx
      .insert(s.contact)
      .values({ phone: `email:${addr}`, name: from?.name?.trim() || addr, email: addr, source: "email", dnd: true, ownerUserId })
      .onConflictDoNothing()
      .returning();
    if (!contact) [contact] = await tx.select().from(s.contact).where(eq(s.contact.phone, `email:${addr}`));
  }
  let [conv] = await tx.select().from(s.conversation).where(and(eq(s.conversation.contactId, contact.id), eq(s.conversation.numberId, numberId), eq(s.conversation.peerPhone, peer)));
  if (!conv) [conv] = await tx.insert(s.conversation).values({ contactId: contact.id, numberId, peerPhone: peer }).returning();

  const at = mail.date && mail.date.getTime() <= Date.now() + 60_000 ? mail.date : new Date();
  const subject = (mail.subject ?? "").trim().slice(0, 500) || null;
  const body = newPartOf(mail.text ?? "") || (mail.html ? "(رسالة بتنسيق HTML)" : "");
  await tx.insert(s.message).values({ conversationId: conv.id, direction: "in", kind: "text", body, status: "received", externalId: `email:${mid}`, emailSubject: subject, emailMessageId: mail.messageId ?? null, senderName: from?.name || null, createdAt: at });
  let n = 1;
  for (const [i, att] of (mail.attachments ?? []).entries()) {
    if (att.related || !att.content?.length) continue; // inline logos and signatures
    const mime = att.contentType || "application/octet-stream";
    const path = await saveFile(att.content, mime, att.filename ?? `file-${i + 1}`);
    await tx.insert(s.message).values({ conversationId: conv.id, direction: "in", kind: kindOf(mime), body: att.filename ?? null, mediaPath: `file:${path}`, mediaMime: mime, status: "received", externalId: `email:${mid}#${i}`, createdAt: at });
    n++;
  }
  await tx.update(s.conversation).set({ lastMessageAt: new Date(), unreadCount: sql`${s.conversation.unreadCount} + ${n}` }).where(eq(s.conversation.id, conv.id));
  await tx.update(s.contact).set({ lastActivityAt: new Date() }).where(eq(s.contact.id, contact.id));
  await tx.execute(sql`select pg_notify('inbox', ${JSON.stringify({ conversationId: conv.id, contactId: contact.id })})`);
  return true;
}

/** Reads new mail of one account (the worker calls it every minute). Returns how many emails were stored. */
export async function pollEmailAccount(companyId: string, numberId: string, db?: Db) {
  const cfg = await withSystem(companyId, (tx) => configOf(tx, numberId), db);
  if (!cfg) return 0;
  try {
    const since = new Date(Date.now() - FIRST_READ_DAYS * 86_400_000);
    const r = await server.fetchNew(cfg, cfg.lastUid, cfg.uidValidity, since);
    let stored = 0;
    for (const m of r.messages) {
      const mail = await simpleParser(m.raw);
      if (await withSystem(companyId, (tx) => storeIncomingEmail(tx, numberId, cfg.address, cfg.ownerUserId, mail), db)) stored++;
    }
    await withSystem(
      companyId,
      async (tx) => {
        await tx.update(s.emailAccount).set({ uidValidity: r.uidValidity, lastUid: r.lastUid, lastCheckAt: new Date(), lastError: null }).where(eq(s.emailAccount.numberId, numberId));
        await tx.update(s.whatsappNumber).set({ status: "connected" }).where(and(eq(s.whatsappNumber.id, numberId), sql`${s.whatsappNumber.status} <> 'connected'`));
      },
      db,
    );
    return stored;
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 300);
    await withSystem(
      companyId,
      async (tx) => {
        await tx.update(s.emailAccount).set({ lastCheckAt: new Date(), lastError: msg }).where(eq(s.emailAccount.numberId, numberId));
        await tx.update(s.whatsappNumber).set({ status: "disconnected", lastStatusAt: new Date() }).where(and(eq(s.whatsappNumber.id, numberId), eq(s.whatsappNumber.status, "connected")));
      },
      db,
    );
    throw e;
  }
}

/** Every email account of the companies that may have one (the platform CRM). */
export async function emailAccountsToPoll(db: Db = getDb()) {
  const rows = await db.execute<{ company_id: string; number_id: string }>(sql`
    SELECT a.company_id, a.number_id FROM email_account a JOIN company c ON c.id = a.company_id WHERE c.is_operator`);
  return rows.rows;
}

/* ---------- outgoing ---------- */

/**
 * Sends one stored outgoing message of an email chat. Threaded on the customer's
 * last email (subject "Re: …", In-Reply-To / References). Returns the Message-ID.
 */
export async function sendEmailMessage(companyId: string, messageId: string, db?: Db) {
  const job = await withSystem(
    companyId,
    async (tx) => {
      const [m] = await tx
        .select({ m: s.message, numberId: s.conversation.numberId, to: sql<string | null>`CASE WHEN ${s.conversation.peerPhone} LIKE 'email:%' THEN substr(${s.conversation.peerPhone}, 7) ELSE ${s.contact.email} END`, name: s.contact.name, companyName: s.company.name })
        .from(s.message)
        .innerJoin(s.conversation, eq(s.conversation.id, s.message.conversationId))
        .innerJoin(s.contact, eq(s.contact.id, s.conversation.contactId))
        .innerJoin(s.company, eq(s.company.id, s.message.companyId))
        .where(eq(s.message.id, messageId));
      if (!m) throw new Error("message not found");
      const cfg = await configOf(tx, m.numberId);
      if (!cfg) throw new Error("email account not found");
      const thread = await tx
        .select({ subject: s.message.emailSubject, mid: s.message.emailMessageId })
        .from(s.message)
        .where(and(eq(s.message.conversationId, m.m.conversationId), isNotNull(s.message.emailMessageId)))
        .orderBy(desc(s.message.createdAt))
        .limit(20);
      return { ...m, cfg, thread };
    },
    db,
  );
  const to = job.to?.trim();
  if (!to || !EMAIL_RE.test(to)) throw new Error("this customer has no email address");
  const last = job.thread[0];
  const base = last?.subject ?? job.thread.find((t) => t.subject)?.subject ?? null;
  const subject = base ? (/^(re|رد)\s*:/i.test(base) ? base : `Re: ${base}`) : `${job.cfg.fromName || job.companyName}`;
  const refs = job.thread.map((t) => t.mid).filter((x): x is string => !!x).reverse();
  const m = job.m;
  const attachments: nodemailer.SendMailOptions["attachments"] = [];
  if (m.kind !== "text" && m.mediaPath?.startsWith("file:")) {
    const path = m.mediaPath.slice(5);
    attachments.push({ filename: path.split("/").pop() ?? "file", content: await loadFile(path), contentType: m.mediaMime ?? undefined });
  }
  const from = job.cfg.fromName ? `"${job.cfg.fromName.replace(/"/g, "")}" <${job.cfg.address}>` : job.cfg.address;
  const r = await server.send(job.cfg, {
    from,
    to: job.name && job.name !== to ? `"${job.name.replace(/"/g, "")}" <${to}>` : to,
    subject,
    text: m.kind === "text" ? (m.body ?? "") : (m.body ?? ""),
    inReplyTo: last?.mid ?? undefined,
    references: refs.length ? refs : undefined,
    attachments,
  });
  await withSystem(companyId, (tx) => tx.update(s.message).set({ emailSubject: subject, emailMessageId: r.messageId }).where(eq(s.message.id, messageId)), db);
  return { externalId: `email:${r.messageId}` };
}
