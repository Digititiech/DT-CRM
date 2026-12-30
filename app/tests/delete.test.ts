import { describe, it, expect, afterAll, beforeEach, vi } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";

vi.mock("../src/lib/messaging", () => ({ messaging: () => ({ deleteDevice: vi.fn(async () => undefined) }) }));
import * as del from "../src/lib/delete/service";

const app = appDb();
const owner = ownerDb();
const admin = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
const agent = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const platform = { id: "boss", platformRole: "admin" };
let num: string, contact: string, conv: string, card: string;
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  for (const [id, role] of [["boss", "admin"], ["ali", "agent"], ["new", "agent"]]) await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
  [{ id: num }] = await q(`INSERT INTO whatsapp_number (company_id, phone, label, type, device_id, status, owner_user_id) VALUES ($1,'971500000001','مبيعات','sales','dev1','connected','ali') RETURNING id`, [CO]);
  [{ id: contact }] = await q(`INSERT INTO contact (company_id, phone, name, owner_user_id) VALUES ($1,'971501110001','مريم','ali') RETURNING id`, [CO]);
  [{ id: conv }] = await q(`INSERT INTO conversation (company_id, contact_id, number_id) VALUES ($1,$2,$3) RETURNING id`, [CO, contact, num]);
  await q(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status) VALUES ($1,$2,'in','text','hi','received')`, [CO, conv]);
  const [{ id: t }] = await q(`SELECT id FROM work_item_type WHERE key='complaint'`);
  [{ id: card }] = await q(`INSERT INTO work_item (company_id, type_id, contact_id, stage) VALUES ($1,$2,$3,'new') RETURNING id`, [CO, t, contact]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("deleting", () => {
  it("needs the typed word and a company admin", async () => {
    await expect(del.deleteWorkItem(admin, card, "نعم")).rejects.toThrow(/type the word/);
    await expect(del.deleteWorkItem(agent, card, "حذف")).rejects.toThrow(/only a company admin/);
    await del.deleteWorkItem(admin, card, " حذف ");
    expect(await q(`SELECT id FROM work_item`)).toHaveLength(0);
    expect(await q(`SELECT id FROM contact`)).toHaveLength(1);
    expect((await q(`SELECT action FROM audit_log WHERE entity='work_item'`))[0].action).toBe("deleted");
  });

  it("a conversation goes with its messages; the customer stays", async () => {
    await del.deleteConversation(admin, conv, "delete");
    expect(await q(`SELECT id FROM message`)).toHaveLength(0);
    expect(await q(`SELECT id FROM contact`)).toHaveLength(1);
  });

  it("a deleted number is gone for good; its chats move to the history record with the customer's responsible", async () => {
    expect(await del.deleteNumber(admin, num, "حذف")).toBe("deleted");
    const rows = await q(`SELECT id, status, phone, device_id, is_history, label FROM whatsapp_number`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "archive", phone: null, device_id: null, is_history: true, label: "سجل المحادثات السابقة" });
    expect(await q(`SELECT number_id FROM conversation`)).toEqual([{ number_id: rows[0].id }]);
    expect(await q(`SELECT id FROM message`)).toHaveLength(1);
    await expect(del.deleteNumber(admin, rows[0].id, "حذف")).rejects.toThrow(/history record cannot be deleted/);
    // the customer's responsible reads it; another employee does not
    const { withActor } = await import("../src/db/client");
    const { conversation } = await import("../src/db/schema");
    expect(await withActor(agent, (tx) => tx.select().from(conversation), app.db)).toHaveLength(1);
    expect(await withActor({ ...agent, userId: "new" }, (tx) => tx.select().from(conversation), app.db)).toHaveLength(0);
  });

  it("chats of two deleted numbers merge per customer, and linking the same phone again brings nothing back", async () => {
    const [{ id: second }] = await q(`INSERT INTO whatsapp_number (company_id, phone, label, type, device_id, status) VALUES ($1,'971500000002','خدمة','customer_service','dev3','connected') RETURNING id`, [CO]);
    const [{ id: c2 }] = await q(`INSERT INTO conversation (company_id, contact_id, number_id) VALUES ($1,$2,$3) RETURNING id`, [CO, contact, second]);
    await q(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status) VALUES ($1,$2,'out','text','later','sent')`, [CO, c2]);
    await del.deleteNumber(admin, num, "حذف");
    await del.deleteNumber(admin, second, "حذف");
    const convs = await q(`SELECT id FROM conversation`);
    expect(convs).toHaveLength(1);
    expect((await q(`SELECT count(*)::int n FROM message WHERE conversation_id=$1`, [convs[0].id]))[0].n).toBe(2);
    const [{ id: fresh }] = await q(`INSERT INTO whatsapp_number (company_id, label, type, device_id, status) VALUES ($1,'جديد','sales','dev2','connected') RETURNING id`, [CO]);
    const { recordLinkedPhone } = await import("../src/lib/admin/numbers");
    const { withSystem } = await import("../src/db/client");
    expect(await withSystem(CO, (tx) => recordLinkedPhone(tx, fresh, "971500000001"), app.db)).toBe(true);
    expect(await q(`SELECT id FROM conversation WHERE number_id=$1`, [fresh])).toHaveLength(0);
  });

  it("the card's chat button opens the customer's chat, or starts one on the owner's number", async () => {
    const { chatForContact } = await import("../src/lib/inbox/start");
    expect(await chatForContact(agent, contact)).toBe(conv);
    const [{ id: other }] = await q(`INSERT INTO contact (company_id, phone, name, owner_user_id) VALUES ($1,'971501110002','سارة','ali') RETURNING id`, [CO]);
    const made = await chatForContact(agent, other);
    expect((await q(`SELECT number_id FROM conversation WHERE id=$1`, [made]))[0].number_id).toBe(num);
    expect(await chatForContact(agent, other)).toBe(made);
  });

  it("chats can be marked read and unread; search finds customers beyond the loaded chats", async () => {
    const { setRead, searchCustomers } = await import("../src/lib/inbox/service");
    await q(`UPDATE conversation SET unread_count = 3`);
    expect(await setRead(agent, [conv], true)).toBe(1);
    expect((await q(`SELECT unread_count FROM conversation`))[0].unread_count).toBe(0);
    await setRead(agent, [conv], false);
    expect((await q(`SELECT unread_count FROM conversation`))[0].unread_count).toBe(1);
    expect((await searchCustomers(agent, "مريم")).map((r) => r.chatId)).toEqual([conv]);
    expect(await searchCustomers(agent, "50111")).toHaveLength(1);
    expect(await searchCustomers(agent, "غير موجود")).toHaveLength(0);
  });

  it("bulk: tag, owner and archive many customers; only an admin deletes them", async () => {
    const { bulkContacts } = await import("../src/lib/contacts/bulk");
    const [{ id: two }] = await q(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971501110009','نورة') RETURNING id`, [CO]);
    expect(await bulkContacts(admin, [contact, two], { kind: "tag_add", tag: "عرض" })).toEqual({ done: 2, failed: 0 });
    expect(await q(`SELECT count(*)::int n FROM contact_tag`)).toEqual([{ n: 2 }]);
    expect(await bulkContacts(admin, [contact, two], { kind: "owner", userId: "new" })).toEqual({ done: 2, failed: 0 });
    expect(await bulkContacts(admin, [two], { kind: "archive" })).toEqual({ done: 1, failed: 0 });
    expect((await bulkContacts(agent, [two], { kind: "delete" })).failed).toBe(1);
    expect(await bulkContacts(admin, [contact, two], { kind: "delete" })).toEqual({ done: 2, failed: 0 });
    expect(await q(`SELECT id FROM contact`)).toHaveLength(0);
  });

  it("bulk by the customers filter: tag, owner, DND and delete every match", async () => {
    const { bulkContactsByQuery } = await import("../src/lib/contacts/bulk");
    await q(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971501110021','زيد أ'), ($1,'971501110022','زيد ب')`, [CO]);
    const qs = "q=" + encodeURIComponent("زيد");
    expect(await bulkContactsByQuery(admin, qs, { kind: "tag_add", tag: "جملة" })).toMatchObject({ done: 2 });
    expect(await bulkContactsByQuery(admin, qs, { kind: "owner", userId: "new" })).toMatchObject({ done: 2 });
    expect(await bulkContactsByQuery(admin, qs, { kind: "dnd_on" })).toMatchObject({ done: 2 });
    await expect(bulkContactsByQuery(agent, qs, { kind: "delete" })).rejects.toThrow();
    expect(await bulkContactsByQuery(admin, qs, { kind: "delete" })).toMatchObject({ done: 2 });
    expect(await q(`SELECT count(*)::int n FROM contact WHERE name LIKE 'زيد%'`)).toEqual([{ n: 0 }]);
  });

  it("a workflow with cards and an employee with records cannot be deleted", async () => {
    await expect(del.deleteWorkType(admin, "complaint", "حذف")).rejects.toThrow(/1 cards/);
    await expect(del.deleteEmployee(admin, "ali", "حذف")).rejects.toThrow(/لا يمكن حذفه.*1 عميل/);
    await expect(del.deleteEmployee(admin, "boss", "حذف")).rejects.toThrow(/yourself/);
    await del.deleteEmployee(admin, "new", "حذف");
    expect(await q(`SELECT id FROM "user" WHERE id='new'`)).toHaveLength(0);
  });

  it("an employee with only history can be deleted; their name stays on it", async () => {
    await q(`INSERT INTO "user" (id, company_id, name, email, role) VALUES ('gone', $1, 'سالم القديم', 'gone@x.test', 'agent')`, [CO]);
    const [c] = await q(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971501110099','عميل') RETURNING id`, [CO]);
    const [n] = await q(`INSERT INTO whatsapp_number (company_id, label, type) VALUES ($1,'x','sales') RETURNING id`, [CO]);
    const [cv] = await q(`INSERT INTO conversation (company_id, contact_id, number_id) VALUES ($1,$2,$3) RETURNING id`, [CO, c.id, n.id]);
    await q(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status, sent_by_user_id) VALUES ($1,$2,'out','text','مرحبا','sent','gone')`, [CO, cv.id]);
    const [t] = await q(`SELECT id FROM work_item_type LIMIT 1`);
    await q(`INSERT INTO work_item (company_id, type_id, contact_id, stage, status, assignee_user_id) VALUES ($1,$2,$3,'done','won','gone')`, [CO, t.id, c.id]);
    await del.deleteEmployee(admin, "gone", "حذف");
    expect(await q(`SELECT sender_name, sent_by_user_id FROM message WHERE body='مرحبا'`)).toEqual([{ sender_name: "سالم القديم", sent_by_user_id: null }]);
    expect(await q(`SELECT former_assignee_name FROM work_item WHERE contact_id=$1`, [c.id])).toEqual([{ former_assignee_name: "سالم القديم" }]);
  });

  it("companies are archived, restorable for 48 hours, then purged", async () => {
    const t0 = new Date("2026-12-25T00:00:00Z");
    const purgeAt = await del.archiveCompany(platform, CO, "حذف", owner.db, t0);
    expect(purgeAt.toISOString()).toBe("2026-12-27T00:00:00.000Z");
    expect((await q(`SELECT status FROM company WHERE id=$1`, [CO]))[0].status).toBe("archived");
    expect(await del.purgeArchivedCompanies(owner.db, new Date("2026-12-26T23:00:00Z"))).toBe(0);
    await del.restoreCompany(platform, CO, owner.db);
    expect((await q(`SELECT status, purge_at FROM company WHERE id=$1`, [CO]))[0]).toEqual({ status: "active", purge_at: null });
    await del.archiveCompany(platform, CO, "حذف", owner.db, t0);
    expect(await del.purgeArchivedCompanies(owner.db, new Date("2026-12-27T00:00:01Z"))).toBe(1);
    expect(await q(`SELECT id FROM company WHERE id=$1`, [CO])).toHaveLength(0);
    expect(await q(`SELECT id FROM contact`)).toHaveLength(0);
  });
});
