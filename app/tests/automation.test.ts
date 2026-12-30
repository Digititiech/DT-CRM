import { describe, it, expect, afterAll, beforeEach, beforeAll } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { seedDefaults } from "../src/db/seed-defaults";
import { processAutomations, check } from "../src/lib/automation/engine";

const app = appDb();
const owner = ownerDb();
let contact: string, tpl: string, number: string;
const T0 = new Date("2026-12-24T10:00:00Z");

async function rule(v: Record<string, unknown>) {
  const cols = Object.keys(v);
  const vals = cols.map((c) => (typeof v[c] === "object" ? JSON.stringify(v[c]) : v[c]));
  await owner.pool.query(
    `INSERT INTO automation_rule (company_id, ${cols.join(",")}) VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(",")})`,
    [CO, ...vals],
  );
}
const job = (event: string, payload: object, runAt = T0) =>
  owner.pool.query(`INSERT INTO automation_job (company_id, event, payload, run_at) VALUES ($1,$2,$3,$4)`, [CO, event, JSON.stringify(payload), runAt]);
const run = (at = T0) => processAutomations(CO, app.db, { now: () => at, random: () => 0.5, baseUrl: "https://crm.test" });

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = "test-secret-0123456789abcdef";
});
beforeEach(async () => {
  await resetData(owner.pool);
  await seedDefaults(owner.pool, CO, "ghl");
  for (const [id, role] of [["ali", "agent"], ["boss", "admin"], ["mgr", "manager"]])
    await owner.pool.query(`INSERT INTO "user" (id, name, email, role, company_id) VALUES ($1,$1,$1||'@x.test',$2,$3)`, [id, role, CO]);
  [{ id: number }] = (await owner.pool.query(`INSERT INTO whatsapp_number (company_id, phone, label, type, status) VALUES ($1,'971500000999','CS','customer_service','connected') RETURNING id`, [CO])).rows;
  [{ id: contact }] = (await owner.pool.query(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971501112223','مريم الكعبي') RETURNING id`, [CO])).rows;
  [{ id: tpl }] = (await owner.pool.query(`INSERT INTO message_template (company_id, name, body_ar) VALUES ($1,'thanks','شكراً {{contact.first_name}}، قيّم خدمتنا: {{form:rating}}') RETURNING id`, [CO])).rows;
  await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'default_assignee_user_id','"ali"')`, [CO]);
});
afterAll(async () => {
  await (await import("../src/db/client")).getPool().end().catch(() => undefined);
  await app.pool.end();
  await owner.pool.end();
});

describe("conditions", () => {
  const ctx = { payload: { answers: { score: 5 } }, contact: { tags: ["VIP"], ownerUserId: null, dnd: false } as never, item: null, company: { name: "x", slug: "x" }, settings: {} as never };
  it("compares numbers, tags and empty values", () => {
    expect(check(ctx, { field: "form.score", op: "gte", value: "4" })).toBe(true);
    expect(check(ctx, { field: "form.score", op: "lte", value: "2" })).toBe(false);
    expect(check(ctx, { field: "", op: "has_tag", value: "vip" })).toBe(true);
    expect(check(ctx, { field: "contact.owner", op: "unset" })).toBe(true);
    expect(check(ctx, { field: "form.missing", op: "neq", value: "a" })).toBe(true);
  });
});

describe("engine", () => {
  it("good rating → personal message queued slowly; bad rating → managers alerted (Otherwise)", async () => {
    await rule({
      name: "rating",
      trigger: "form.submitted",
      conditions: [{ field: "form.score", op: "gte", value: "4" }],
      actions: [{ type: "send_template", templateId: tpl }],
      else_actions: [{ type: "notify", users: ["managers"], text: "تقييم منخفض من {{contact.name}}" }],
    });
    await job("form.submitted", { contactId: contact, answers: { score: 5 } });
    await job("form.submitted", { contactId: contact, answers: { score: 2 } });
    expect(await run()).toBe(2);
    const msgs = (await owner.pool.query(`SELECT body, status, scheduled_at FROM message ORDER BY scheduled_at`)).rows;
    expect(msgs).toHaveLength(1);
    expect(msgs[0].status).toBe("scheduled");
    expect(msgs[0].body).toMatch(/^شكراً مريم، قيّم خدمتنا: https:\/\/crm\.test\/f\/[a-z0-9-]+\/rating\?c=/);
    expect(new Date(msgs[0].scheduled_at).getTime() - T0.getTime()).toBe(40_000); // 20 + 0.5*41 → 40 s
    const n = (await owner.pool.query(`SELECT user_id, title FROM notification WHERE kind='automation' ORDER BY user_id`)).rows;
    expect(n.map((x) => x.user_id)).toEqual(["boss", "mgr"]);
    expect(n[0].title).toBe("تقييم منخفض من مريم الكعبي");
  });

  it("messages on one number are spaced out, never sent together", async () => {
    await rule({ name: "two", trigger: "form.submitted", actions: [{ type: "send_text", text: "1" }, { type: "send_text", text: "2" }] });
    await job("form.submitted", { contactId: contact });
    await run();
    const at = (await owner.pool.query(`SELECT scheduled_at FROM message ORDER BY scheduled_at`)).rows.map((r) => new Date(r.scheduled_at).getTime());
    expect(at[1] - at[0]).toBe(40_000);
  });

  it("outside working hours a message waits for opening time, unless the company turned that off", async () => {
    const night = new Date("2026-12-24T19:30:00Z"); // 23:30 in Dubai, after the default 20:00 close
    await rule({ name: "n", trigger: "form.submitted", actions: [{ type: "send_text", text: "hi" }] });
    await job("form.submitted", { contactId: contact }, night);
    await run(night);
    let [m] = (await owner.pool.query(`SELECT scheduled_at FROM message`)).rows;
    expect(new Date(m.scheduled_at).toISOString()).toBe("2026-12-26T04:00:00.000Z"); // Friday is closed: 08:00 Dubai on Saturday
    await owner.pool.query(`DELETE FROM message`);
    await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'settings.region','{"sendInHoursOnly":false}') ON CONFLICT (company_id, key) DO UPDATE SET value = excluded.value`, [CO]);
    await job("form.submitted", { contactId: contact }, night);
    await run(night);
    [m] = (await owner.pool.query(`SELECT scheduled_at FROM message`)).rows;
    expect(new Date(m.scheduled_at).getTime() - night.getTime()).toBeLessThan(120_000);
  });

  it("turning the hours switch off re-times messages already waiting; an employee's scheduled message never holds the queue", async () => {
    const night = new Date("2026-12-24T19:30:00Z");
    await rule({ name: "n", trigger: "form.submitted", actions: [{ type: "send_text", text: "hi" }] });
    await job("form.submitted", { contactId: contact }, night);
    await run(night);
    expect(new Date((await owner.pool.query(`SELECT scheduled_at FROM message`)).rows[0].scheduled_at).toISOString()).toBe("2026-12-26T04:00:00.000Z");
    process.env.DATABASE_URL = app.pool.options.connectionString;
    const { saveSection, getCompanySettings } = await import("../src/lib/settings/company");
    const { withSystem } = await import("../src/db/client");
    const region = (await withSystem(CO, (tx) => getCompanySettings(tx), app.db)).region;
    const before = Date.now();
    await saveSection({ kind: "system", companyId: CO }, "region", { ...region, sendInHoursOnly: false });
    const at = new Date((await owner.pool.query(`SELECT scheduled_at FROM message`)).rows[0].scheduled_at).getTime();
    expect(at - before).toBeLessThan(120_000);
    // a message an employee scheduled for next week does not push new automatic messages back
    const [{ id: conv }] = (await owner.pool.query(`SELECT conversation_id AS id FROM message`)).rows;
    await owner.pool.query(`INSERT INTO message (company_id, conversation_id, direction, kind, body, status, scheduled_at, sent_by_user_id) VALUES ($1,$2,'out','text','later','scheduled', now() + interval '7 days', 'boss')`, [CO, conv]);
    await job("form.submitted", { contactId: contact });
    await run();
    const auto = (await owner.pool.query(`SELECT max(scheduled_at) t FROM message WHERE sent_by_user_id IS NULL`)).rows[0].t;
    expect(new Date(auto).getTime() - Date.now()).toBeLessThan(5 * 60_000);
  });

  it("do-not-disturb customers get no automated messages", async () => {
    await owner.pool.query(`UPDATE contact SET dnd = true`);
    await rule({ name: "x", trigger: "form.submitted", actions: [{ type: "send_text", text: "hi" }, { type: "add_tag", tag: "seen" }] });
    await job("form.submitted", { contactId: contact });
    await run();
    expect((await owner.pool.query(`SELECT count(*)::int n FROM message`)).rows[0].n).toBe(0);
    const j = (await owner.pool.query(`SELECT log FROM automation_job`)).rows[0];
    expect(j.log.join(" ")).toContain("do not disturb");
  });

  it("waits pause the rule and resume later", async () => {
    await rule({ name: "w", trigger: "contact.created", actions: [{ type: "add_tag", tag: "a" }, { type: "wait", minutes: 10 }, { type: "add_tag", tag: "b" }] });
    await job("contact.created", { contactId: contact });
    await run();
    const tags = async () => (await owner.pool.query(`SELECT t.name FROM contact_tag ct JOIN tag t ON t.id = ct.tag_id ORDER BY 1`)).rows.map((r) => r.name);
    expect(await tags()).toEqual(["a"]);
    expect(await run(new Date(T0.getTime() + 5 * 60e3))).toBe(0);
    expect(await run(new Date(T0.getTime() + 11 * 60e3))).toBe(1);
    expect(await tags()).toEqual(["a", "b"]);
  });

  it("new-customer intake: default owner, intake request and a task", async () => {
    await rule({
      name: "intake",
      trigger: "contact.created",
      conditions: [{ field: "contact.owner", op: "unset" }],
      actions: [{ type: "assign_owner", userId: "default" }, { type: "create_item", typeKey: "general_inquiry" }, { type: "create_task", title: "رحّب بـ {{contact.name}}", assignee: "owner", dueHours: 2 }],
    });
    await job("contact.created", { contactId: contact });
    await run();
    expect((await owner.pool.query(`SELECT owner_user_id FROM contact`)).rows[0].owner_user_id).toBe("ali");
    expect((await owner.pool.query(`SELECT count(*)::int n FROM work_item`)).rows[0].n).toBe(1);
    const t = (await owner.pool.query(`SELECT title, assignee_user_id, source FROM task`)).rows[0];
    expect(t).toEqual({ title: "رحّب بـ مريم الكعبي", assignee_user_id: "ali", source: "automation" });
    // the new request raised its own event, ready for the next tick
    expect((await owner.pool.query(`SELECT count(*)::int n FROM automation_job WHERE event='item.created' AND status='pending'`)).rows[0].n).toBe(1);
  });

  it("trigger filters narrow rules, and turned-off rules don't run", async () => {
    await rule({ name: "only-complaints", trigger: "item.stage_changed", trigger_filter: { to: "solved" }, actions: [{ type: "add_tag", tag: "complaint solved" }] });
    await rule({ name: "off", trigger: "item.stage_changed", active: false, actions: [{ type: "add_tag", tag: "never" }] });
    await job("item.stage_changed", { contactId: contact, to: "pending" });
    await job("item.stage_changed", { contactId: contact, to: "solved" });
    await run();
    const tags = (await owner.pool.query(`SELECT t.name FROM contact_tag ct JOIN tag t ON t.id = ct.tag_id`)).rows.map((r) => r.name);
    expect(tags).toEqual(["complaint solved"]);
  });

  it("a failing job is retried, then marked failed, without blocking others", async () => {
    await rule({ name: "bad", trigger: "form.submitted", actions: [{ type: "move_stage", stage: "x" }] });
    await job("form.submitted", { contactId: contact, workItemId: "00000000-0000-0000-0000-00000000dead" });
    await job("form.submitted", { contactId: "not-a-uuid" });
    await run();
    const rows = (await owner.pool.query(`SELECT status, attempts, error FROM automation_job ORDER BY created_at`)).rows;
    expect(rows[0].status).toBe("done"); // missing request: logged, not an error
    expect(rows[1]).toMatchObject({ status: "pending", attempts: 1 });
    await run(new Date(T0.getTime() + 2 * 60e3));
    await run(new Date(T0.getTime() + 4 * 60e3));
    expect((await owner.pool.query(`SELECT status FROM automation_job ORDER BY created_at`)).rows[1].status).toBe("failed");
  });

  it("assigning a card fires item.assigned; a workflow filter matches cards whose event did not carry it", async () => {
    process.env.DATABASE_URL = app.pool.options.connectionString;
    const { reassignWorkItem } = await import("../src/lib/work/service");
    const [t] = (await owner.pool.query(`SELECT id, key FROM work_item_type WHERE company_id=$1 AND key='complaint'`, [CO])).rows;
    const [w] = (await owner.pool.query(`INSERT INTO work_item (company_id, type_id, contact_id, stage) VALUES ($1,$2,$3,'new') RETURNING id`, [CO, t.id, contact])).rows;
    const [u] = (await owner.pool.query(`SELECT id FROM "user" WHERE company_id=$1 AND role='agent' LIMIT 1`, [CO])).rows;
    const [boss] = (await owner.pool.query(`SELECT id FROM "user" WHERE company_id=$1 AND role='admin' LIMIT 1`, [CO])).rows;
    await rule({ name: "to mine", trigger: "item.assigned", trigger_filter: { typeKey: t.key, to: u.id }, actions: [{ type: "move_stage", stage: "pending" }] });
    await rule({ name: "stage+type", trigger: "item.stage_changed", trigger_filter: { typeKey: t.key }, actions: [{ type: "add_tag", tag: "moved" }] });
    await reassignWorkItem({ kind: "user", userId: boss.id, role: "admin", companyId: CO }, w.id, u.id);
    const later = new Date(Date.now() + 60_000); // the job was queued at the real time
    await run(later);
    await run(later);
    expect((await owner.pool.query(`SELECT stage FROM work_item WHERE id=$1`, [w.id])).rows[0].stage).toBe("pending");
    expect((await owner.pool.query(`SELECT t.name FROM contact_tag ct JOIN tag t ON t.id = ct.tag_id`)).rows.map((r) => r.name)).toEqual(["moved"]);
  });

  it("automations can move a request and leave a note on it", async () => {
    const [t] = (await owner.pool.query(`SELECT id FROM work_item_type WHERE company_id=$1 AND key='complaint'`, [CO])).rows;
    const [w] = (await owner.pool.query(`INSERT INTO work_item (company_id, type_id, contact_id, stage) VALUES ($1,$2,$3,'new') RETURNING id`, [CO, t.id, contact])).rows;
    await rule({ name: "n", trigger: "item.created", actions: [{ type: "move_stage", stage: "pending" }, { type: "add_note", text: "نُقلت تلقائياً للعميل {{contact.name}}" }] });
    await job("item.created", { workItemId: w.id });
    await run();
    expect((await owner.pool.query(`SELECT stage FROM work_item WHERE id=$1`, [w.id])).rows[0].stage).toBe("pending");
    expect((await owner.pool.query(`SELECT body, user_id FROM work_item_note`)).rows).toEqual([{ body: "نُقلت تلقائياً للعميل مريم الكعبي", user_id: null }]);
  });
});

describe("automatic messages waiting to go", () => {
  it("are counted by number and origin, and cancelled without touching what people scheduled or campaigns", async () => {
    const { waitingMessages, cancelWaiting } = await import("../src/lib/automation/waiting");
    process.env.DATABASE_URL = app.pool.options.connectionString;
    const boss = { kind: "user", userId: "boss", role: "admin", companyId: CO } as const;
    const conv = (await owner.pool.query(`INSERT INTO conversation (company_id, contact_id, number_id) VALUES ($1,$2,$3) RETURNING id`, [CO, contact, number])).rows[0].id;
    const put = (origin: string | null, by: string | null, n: number, status = "scheduled") =>
      owner.pool.query(`INSERT INTO message (company_id, conversation_id, direction, body, status, scheduled_at, origin, sent_by_user_id) SELECT $1,$2,'out','أهلاً '||g,$3,now()+interval '9 hours'+g*interval '40 seconds',$4,$5 FROM generate_series(1,$6) g`, [CO, conv, status, origin, by, n]);
    await put("automation", null, 30);
    await put("api", null, 5);
    await put(null, "ali", 2); // an employee's own
    await put("campaign", null, 3);
    await put("automation", null, 1, "sent");
    const g = await waitingMessages(boss);
    expect(g.map((x) => [x.number, x.origin, x.count, x.sample])).toEqual([["CS", "automation", 30, "أهلاً 1"], ["CS", "api", 5, "أهلاً 1"]]);
    await expect(cancelWaiting(boss, {}, "نعم")).rejects.toThrow("type the word");
    await expect(cancelWaiting({ ...boss, userId: "ali", role: "agent" }, {}, "حذف")).rejects.toThrow("only a company admin");
    expect(await cancelWaiting(boss, { origin: "api" }, "حذف")).toBe(5);
    expect(await cancelWaiting(boss, {}, "حذف")).toBe(30);
    expect((await owner.pool.query(`SELECT origin, status, count(*)::int n FROM message GROUP BY 1,2 ORDER BY 3`)).rows).toEqual([{ origin: "automation", status: "sent", n: 1 }, { origin: null, status: "scheduled", n: 2 }, { origin: "campaign", status: "scheduled", n: 3 }]);
    expect((await owner.pool.query(`SELECT data->>'count' n FROM audit_log WHERE action = 'waiting.cancelled' ORDER BY id`)).rows.map((x) => x.n)).toEqual(["5", "30"]);
  });
});
