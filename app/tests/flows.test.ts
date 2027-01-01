import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { articleBy, fillBody } from "@/lib/help";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import { withSystem, type Actor } from "../src/db/client";
import { processAutomations } from "../src/lib/automation/engine";
import { emit } from "../src/lib/automation/emit";
import { EXECUTORS } from "../src/lib/flows/actions";
import { after, cleanDef, issuesOf, settle } from "../src/lib/flows/define";
import { ACTIONS, EVENTS, NOTES_TEXT, VARS, type ActionDef, type EventDef } from "../src/lib/flows/registry";
import { processFlows } from "../src/lib/flows/run";
import * as svc from "../src/lib/flows/service";
import { nextFire, zoned } from "../src/lib/flows/time";
import { addPayment, markOverdue } from "../src/lib/finance/service";
import { ENDPOINTS } from "../src/lib/integrations/reference";
import { existsSync, readFileSync } from "node:fs";

const app = appDb();
const owner = ownerDb();
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
const adm = (companyId = CO): Actor => ({ kind: "user", userId: companyId === CO ? "adm1" : "adm2", role: "admin", companyId });
let cid: string;

const step = (id: string, type: string, w: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({ id, type, with: w, ...more });
const def = (trigger: unknown, steps: unknown[], more: Record<string, unknown> = {}) => ({ trigger, steps, ...more });
const live = async (d: unknown, a = adm()) => {
  const id = await svc.createFlow(a, "مسار");
  await svc.saveFlowDraft(a, id, { def: d });
  await svc.publishFlow(a, id);
  return id;
};
// The database stamps microseconds, JavaScript milliseconds: look a moment later so a job made in this same millisecond is due.
const tick = async (now = new Date(Date.now() + 50), co = CO) => {
  for (let i = 0; i < 4; i++) {
    await processAutomations(co, app.db, { now: () => now, random: () => 0 });
    await processFlows(co, app.db, { now: () => now, random: () => 0, baseUrl: "https://x.test" });
  }
};
const fire = (event: Parameters<typeof emit>[1], payload: Record<string, unknown>, co = CO) => withSystem(co, (tx) => emit(tx, event, payload), app.db);
const runs = (flowId: string) => q(`SELECT * FROM flow_run WHERE flow_id=$1 ORDER BY created_at`, [flowId]);
const steps = (flowId: string) => q(`SELECT l.* FROM flow_step_log l JOIN flow_run r ON r.id=l.run_id WHERE r.flow_id=$1 ORDER BY l.at`, [flowId]);
const texts = async () => (await q(`SELECT body FROM message ORDER BY scheduled_at, created_at`)).map((m) => m.body);
const later = (h: number, from = new Date()) => new Date(from.getTime() + h * 3600e3);

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  process.env.BETTER_AUTH_URL = "https://x.test";
  await resetData(owner.pool);
  await owner.pool.query(`INSERT INTO setting (company_id, key, value) VALUES ($1,'settings.company','{"legalNameAr":"شركة الاختبار"}'), ($1,'settings.finance','{"vatStatus":"not_registered"}') ON CONFLICT DO NOTHING`, [CO]);
  await q(`INSERT INTO platform_setting (key, value) VALUES ('config', '{"rollout":{"flows":"plans"}}') ON CONFLICT (key) DO UPDATE SET value=excluded.value`);
  await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified) VALUES ('adm1','Admin','adm@co.test','admin',$1,true), ('agt1','Agent','agt@co.test','agent',$1,true), ('adm2','Admin2','adm2@co.test','admin',$2,true) ON CONFLICT DO NOTHING`, [CO, OTHER_CO]);
  await q(`INSERT INTO whatsapp_number (company_id, label, phone, status, type) VALUES ($1,'خدمة','971500000099','connected','customer_service')`, [CO]);
  [{ id: cid }] = await q(`INSERT INTO contact (company_id, phone, name, owner_user_id) VALUES ($1,'971500000001','سالم علي','agt1') RETURNING id`, [CO]);
});
afterAll(async () => {
  await q(`DELETE FROM platform_setting WHERE key='config'`);
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("the registry stays complete (owner's rule: automation, API and help move together)", () => {
  const eps = new Set(ENDPOINTS.flatMap((g) => g.endpoints.map((e) => `${e.method} ${e.path}`)));
  it("every action has words in both languages, an executor and its API counterpart", () => {
    for (const [k, a] of Object.entries(ACTIONS) as [string, ActionDef][]) {
      expect(a.ar && a.en && a.desc.ar && a.desc.en, k).toBeTruthy();
      expect(EXECUTORS[k as keyof typeof EXECUTORS], k).toBeTypeOf("function");
      if (a.api === null) expect(["control", "team"], k).toContain(a.group);
      else expect(eps.has(a.api), `${k} → ${a.api}`).toBe(true);
    }
  });
  it("every event is described and every documented endpoint has a route with its method", () => {
    for (const [k, e] of Object.entries(EVENTS) as [string, EventDef][]) expect(e.ar && e.en && e.desc.ar && e.desc.en, k).toBeTruthy();
    for (const e of eps) {
      const [method, path] = e.split(" ");
      const file = `src/app/api/v1${path.replace(/\{(\w+)\}/g, "[$1]")}/route.ts`;
      expect(existsSync(file), file).toBe(true);
      expect(readFileSync(file, "utf8"), file).toContain(`export const ${method} `);
    }
  });
  it("the help text names every event and action", () => {
    for (const lang of ["ar", "en"] as const) {
      const help = fillBody(articleBy("flow-reference", false)![lang].body, lang);
      for (const x of [...Object.values(EVENTS), ...Object.values(ACTIONS)]) expect(help, `${lang}: ${x[lang]}`).toContain(x[lang]);
    }
  });
  it("notes used by the engine have words; variables are unique", () => {
    const src = readFileSync("src/lib/flows/actions.ts", "utf8") + readFileSync("src/lib/flows/run.ts", "utf8") + readFileSync("src/lib/flows/start.ts", "utf8");
    for (const m of src.matchAll(/(?:skip\(|note: )"(\w+)"/g)) expect(NOTES_TEXT[m[1]], m[1]).toBeTruthy();
    expect(new Set(VARS.map((v) => v.key)).size).toBe(VARS.length);
  });
});

describe("calendar", () => {
  const tz = "Asia/Dubai";
  const f = (t: object, now: string) => nextFire({ kind: "schedule", time: "09:00", audience: { kind: "none" }, ...t } as never, tz, new Date(now))?.toISOString() ?? null;
  it("fires at the company's own clock", () => {
    expect(zoned("2027-01-04", "09:00", tz).toISOString()).toBe("2027-01-04T05:00:00.000Z");
    expect(zoned("2027-07-01", "09:00", "Europe/London").toISOString()).toBe("2027-07-01T08:00:00.000Z");
    expect(f({ freq: "daily" }, "2027-01-04T05:00:00Z")).toBe("2027-01-05T05:00:00.000Z"); // exactly now = next day
    expect(f({ freq: "weekly", weekdays: [5] }, "2027-01-04T06:00:00Z")).toBe("2027-01-08T05:00:00.000Z");
    expect(f({ freq: "once", date: "2027-01-03" }, "2027-01-04T06:00:00Z")).toBeNull();
  });
  it("the 31st means the last day of short months; 29 February is kept in every year", () => {
    expect(f({ freq: "monthly", day: 31 }, "2027-02-01T00:00:00Z")).toBe("2027-02-28T05:00:00.000Z");
    expect(f({ freq: "monthly", day: 31 }, "2027-02-28T06:00:00Z")).toBe("2027-03-31T05:00:00.000Z");
    expect(f({ freq: "yearly", month: 2, day: 29 }, "2027-01-01T00:00:00Z")).toBe("2027-02-28T05:00:00.000Z");
  });
});

describe("definition", () => {
  it("rebuilds untrusted input and keeps ids unique", () => {
    const d = cleanDef({ trigger: { kind: "event", event: "nope", filter: { x: "1" } }, steps: [{ type: "drop_database" }, { id: "a", type: "stop" }, { id: "a", type: "add_tag", with: { tag: "x", evil: 1 } }], options: { allowFinance: "yes" } });
    expect(d.trigger).toEqual({ kind: "event", event: "contact.created" });
    expect(d.steps).toHaveLength(2);
    expect(d.steps[1].id).not.toBe("a");
    expect(d.steps[1].with).toEqual({ tag: "x" });
    expect(d.options.allowFinance).toBe(false);
  });
  it("walks into and out of nested branches, empty ones too", () => {
    const d = cleanDef(def({ kind: "manual" }, [step("a", "if", {}, { then: [step("b", "if", {}, { then: [step("c", "stop")], else: [] })], else: [] }), step("d", "stop")]));
    expect(after(d, [0, "then", 0, "then", 0])).toEqual([1]);
    expect(settle(d, [0, "then", 0, "else", 0])).toEqual([1]);
    expect(settle(d, [0, "else", 0])).toEqual([1]);
    expect(after(d, [1])).toBeNull();
  });
  it("finds what would fail before it is published", () => {
    const codes = (d: unknown) => issuesOf(cleanDef(d)).map((i) => i.code);
    expect(codes(def({ kind: "manual" }, []))).toEqual(["no_steps"]);
    expect(codes(def({ kind: "schedule", freq: "daily", time: "09:00" }, [step("a", "send_text", { text: "x" })]))).toEqual(["needs_contact"]);
    expect(codes(def({ kind: "event", event: "contact.created" }, [step("a", "issue_doc")]))).toEqual(["needs_doc", "finance_off"]);
    const inv = step("i", "create_invoice", { lines: [{ description: "x", price: "10", qty: "1" }] });
    expect(codes(def({ kind: "manual" }, [inv, step("s", "send_doc")]))).toEqual(["issue_first"]);
    expect(codes(def({ kind: "manual" }, [inv, step("i2", "issue_doc"), step("s", "send_doc", { text: "{{steps.i2.number}} {{doc.link}}" })], { options: { allowFinance: true } }))).toEqual([]);
    expect(codes(def({ kind: "manual" }, [step("a", "send_text", { text: "{{doc.number}} {{steps.zz.number}} {{typo}}" })]))).toEqual(["unknown_var", "unknown_var", "unknown_var"]);
    expect(codes(def({ kind: "manual" }, [step("x", "stop"), step("a", "add_tag", { tag: "x" })]))).toEqual(["unreachable"]);
    // Only one branch creates the card, so after they meet there may be none.
    expect(codes(def({ kind: "manual" }, [step("a", "if", {}, { conditions: [{ field: "contact.name", op: "set" }], then: [step("b", "create_item", { typeKey: "k" })], else: [] }), step("c", "add_note", { text: "x" })]))).toEqual(["needs_card"]);
  });
});

describe("running", () => {
  it("runs on an event, waits, survives, and finishes on the version it started with", async () => {
    const id = await live(def({ kind: "event", event: "contact.created" }, [step("a", "send_text", { text: "أهلاً {{contact.first_name}}" }), step("w", "wait", { amount: 2, unit: "days" }), step("b", "add_tag", { tag: "قديم" })]));
    await fire("contact.created", { contactId: cid });
    await tick();
    expect(await texts()).toEqual(["أهلاً سالم"]);
    expect(await runs(id)).toMatchObject([{ status: "waiting", contact_id: cid }]);
    // The flow changes while the run waits.
    await svc.saveFlowDraft(adm(), id, { def: def({ kind: "event", event: "contact.created" }, [step("a", "add_tag", { tag: "جديد" })]) });
    expect(await svc.publishFlow(adm(), id)).toBe(2);
    await tick(later(24));
    expect((await runs(id))[0].status).toBe("waiting");
    await tick(later(49));
    expect((await runs(id))[0].status).toBe("done");
    expect((await q(`SELECT t.name FROM contact_tag ct JOIN tag t ON t.id=ct.tag_id`)).map((x) => x.name)).toEqual(["قديم"]);
    await tick(later(60));
    expect(await texts()).toHaveLength(1);
  });

  it("branches by the data of the moment and reads numbers as numbers", async () => {
    await q(`UPDATE contact SET custom='{"score":"9"}' WHERE id=$1`, [cid]);
    const d = (value: string) => def({ kind: "manual" }, [step("a", "if", {}, { conditions: [{ field: "contact.field.score", op: "gt", value }], then: [step("y", "add_tag", { tag: "yes" })], else: [step("n", "add_tag", { tag: "no" })] }), step("z", "add_tag", { tag: "end" })]);
    const id = await live(d("10"));
    await svc.runFlowNow(adm(), id, { contactId: cid });
    await tick();
    expect((await steps(id)).map((x) => [x.step_id, x.note])).toEqual([["a", "no"], ["n", null], ["z", null]]);
  });

  it("respects do-not-disturb, the daily limit, and the stop-everything switch", async () => {
    const id = await live(def({ kind: "event", event: "contact.created" }, [step("a", "send_text", { text: "1" }), step("b", "send_text", { text: "2" }), step("c", "send_text", { text: "3" })]));
    await svc.updateFlowSettings(adm(), { dailyCap: 2 });
    await fire("contact.created", { contactId: cid });
    await tick();
    expect(await texts()).toEqual(["1", "2"]);
    expect((await steps(id)).at(-1)).toMatchObject({ status: "skipped", note: "day_cap" });
    await svc.updateFlowSettings(adm(), { paused: true });
    await fire("contact.created", { contactId: cid });
    await tick();
    expect(await runs(id)).toHaveLength(1);
    await svc.updateFlowSettings(adm(), { paused: false });
    await q(`UPDATE contact SET dnd=true`);
    await fire("contact.created", { contactId: cid });
    await tick();
    expect((await steps(id)).slice(-3).every((x) => x.note === "dnd")).toBe(true);
  });

  it("filters, entry conditions and re-entry rules decide who gets in", async () => {
    await q(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971500000002','بلا مسؤول')`, [CO]);
    const once = await live(def({ kind: "event", event: "message.received", filter: { numberId: "n1" } }, [step("a", "add_tag", { tag: "x" })], { conditions: [{ field: "message.text", op: "contains", value: "سعر" }], options: { reentry: "once" } }));
    await fire("message.received", { contactId: cid, numberId: "n2", text: "كم السعر" });
    await fire("message.received", { contactId: cid, numberId: "n1", text: "مرحبا" });
    await tick();
    expect(await runs(once)).toHaveLength(0);
    for (let i = 0; i < 3; i++) await fire("message.received", { contactId: cid, numberId: "n1", text: "كم السعر" });
    await tick();
    expect(await runs(once)).toHaveLength(1);
  });

  it("a flow that keeps triggering itself is switched off and the admin is told", async () => {
    const id = await live(def({ kind: "event", event: "message.received" }, [step("a", "add_tag", { tag: "x" })]));
    for (let i = 0; i < 25; i++) await fire("message.received", { contactId: cid, text: "x" });
    await tick();
    expect(await runs(id)).toHaveLength(20);
    expect((await svc.getFlow(adm(), id)).flow).toMatchObject({ active: false, pausedReason: "loop" });
    expect(await q(`SELECT 1 FROM notification WHERE user_id='adm1' AND title LIKE '%تلقائياً%'`)).toHaveLength(1);
    // A card that creates a card stops after three rounds.
    const ty = { key: "loopy" };
    await q(`INSERT INTO work_item_type (company_id, key, name_ar, name_en, stages) VALUES ($1,'loopy','تجربة','Test','[{"key":"new","nameAr":"جديد","nameEn":"New"}]') ON CONFLICT DO NOTHING`, [CO]);
    {
      await live(def({ kind: "event", event: "item.created" }, [step("a", "create_item", { typeKey: ty.key })]));
      const [w] = await q(`INSERT INTO work_item (company_id, type_id, contact_id, stage) SELECT company_id, id, $2, 'new' FROM work_item_type WHERE key=$1 AND company_id=$3 RETURNING id`, [ty.key, cid, CO]);
      await fire("item.created", { workItemId: w.id, contactId: cid });
      for (let i = 0; i < 5; i++) await tick();
      expect(Number((await q(`SELECT count(*) n FROM work_item`))[0].n)).toBe(5); // the first one and four rounds
    }
  });

  it("a failed step keeps what was done, repeats nothing, and is retried from its place", async () => {
    const id = await live(def({ kind: "manual" }, [step("a", "add_tag", { tag: "قبل" }), step("p", "create_invoice", { lines: [{ description: "خدمة", price: "{{contact.field.price}}", qty: "1" }] }), step("z", "add_tag", { tag: "بعد" })]));
    const { runId } = await svc.runFlowNow(adm(), id, { contactId: cid }, "k1");
    expect((await svc.runFlowNow(adm(), id, { contactId: cid }, "k1"))).toEqual({ runId, started: false });
    await tick();
    expect((await runs(id))[0]).toMatchObject({ status: "failed", error: "a line has no price" });
    expect(await q(`SELECT 1 FROM fin_doc`)).toHaveLength(0);
    await q(`UPDATE contact SET custom='{"price":"250"}' WHERE id=$1`, [cid]);
    await svc.retryRun(adm(), runId);
    await tick();
    expect((await runs(id))[0].status).toBe("done");
    expect((await steps(id)).map((x) => x.step_id)).toEqual(["a", "p", "p", "z"]);
    expect((await q(`SELECT total FROM fin_doc`))[0].total).toBe("250.000");
  });

  it("switching off holds waiting runs; cancelling ends them", async () => {
    const id = await live(def({ kind: "manual" }, [step("w", "wait", { amount: 1, unit: "hours" }), step("a", "add_tag", { tag: "x" })]));
    await svc.runFlowNow(adm(), id, { contactId: cid });
    await tick();
    await svc.setFlowActive(adm(), id, false);
    await tick(later(2));
    expect((await runs(id))[0].status).toBe("waiting");
    await svc.setFlowActive(adm(), id, true);
    await tick(later(2));
    expect((await runs(id))[0].status).toBe("done");
    await svc.runFlowNow(adm(), id, { contactId: cid });
    expect(await svc.cancelRuns(adm(), id)).toBe(1);
  });
});

describe("subscription billing (the first real use)", () => {
  const D = (s: string) => new Date(s);
  it("monthly invoice → overdue reminder → payment stops it → receipt", async () => {
    await q(`INSERT INTO tag (company_id, name) VALUES ($1,'مشترك')`, [CO]);
    await q(`INSERT INTO contact_tag (company_id, contact_id, tag_id) SELECT $1, $2, id FROM tag`, [CO, cid]);
    await q(`INSERT INTO contact (company_id, phone, name) VALUES ($1,'971500000003','ليس مشتركاً')`, [CO]);
    const [item] = await q(`INSERT INTO fin_item (company_id, name, price, tax_rate) VALUES ($1,'اشتراك شهري','300',5) RETURNING id`, [CO]);
    const bill = await live(def({ kind: "schedule", freq: "monthly", day: 1, time: "09:00", audience: { kind: "tag", tag: "مشترك" } }, [step("c", "create_invoice", { lines: [{ itemId: item.id }], days: "5" }), step("i", "issue_doc"), step("s", "send_doc", { text: "فاتورتك {{doc.number}}" })], { options: { allowFinance: true } }));
    const remind = await live(def({ kind: "event", event: "invoice.overdue" }, [step("a", "send_text", { text: "متبقي {{doc.balance}} {{doc.currency}} {{doc.link}}" }), step("w", "wait", { amount: 3, unit: "days" }), step("b", "send_text", { text: "تذكير ثان" })], { options: { stopOn: ["invoice.paid"] } }));
    const thanks = await live(def({ kind: "event", event: "payment.received" }, [step("r", "send_receipt")]));

    const first = (await q(`SELECT next_run_at FROM flow WHERE id=$1`, [bill]))[0].next_run_at as Date;
    await tick(new Date(first.getTime() - 60e3));
    expect(await runs(bill)).toHaveLength(0);
    await tick(first);
    await tick(first); // a second worker pass never bills twice
    expect(await runs(bill)).toHaveLength(1);
    const [doc] = await q(`SELECT * FROM fin_doc`);
    expect(doc).toMatchObject({ kind: "invoice", status: "issued", total: "300.000", contact_id: cid });
    expect((await texts())[0]).toBe(`فاتورتك ${doc.number}\nhttps://x.test/d/${doc.public_token}`);

    await q(`UPDATE fin_doc SET due_date = '2020-01-01'`);
    expect(await markOverdue(CO, app.db)).toBe(1);
    expect(await markOverdue(CO, app.db)).toBe(0);
    await q(`UPDATE automation_job SET run_at = now() - interval '1 minute'`);
    await tick(first);
    expect((await texts()).at(-1)).toBe(`متبقي 300.00 AED https://x.test/d/${doc.public_token}`);
    expect((await runs(remind))[0].status).toBe("waiting");

    await addPayment({ kind: "system", companyId: CO }, { docId: doc.id, amount: "300", method: "cash" });
    await tick(first);
    expect((await runs(remind))[0].status).toBe("cancelled");
    expect((await steps(remind)).at(-1)).toMatchObject({ note: "stop_on" });
    expect(await runs(thanks)).toHaveLength(1);
    expect((await texts()).at(-1)).toMatch(/^https:\/\/x\.test\/r\//);
    await tick(later(100, first));
    expect((await texts()).filter((t) => t === "تذكير ثان")).toHaveLength(0);
    const [b] = await q(`SELECT sum(debit)=sum(credit) ok FROM fin_journal_line`);
    expect(b.ok).toBe(true);

    // Next month: one more invoice, not a copy of the first.
    await tick(later(24 * 32, first));
    expect((await q(`SELECT count(*)::int n FROM fin_doc`))[0].n).toBe(2);
  });

  it("will not post to the books unless the manager allowed it", async () => {
    await expect(live(def({ kind: "manual" }, [step("c", "create_invoice", { lines: [{ description: "x", price: "1", qty: "1" }] }), step("i", "issue_doc")]))).rejects.toMatchObject({ issues: [{ code: "finance_off", stepId: "i" }] });
  });

  it("dates: 30 days before a contract ends, and monthly on the subscription day", async () => {
    await q(`UPDATE contact SET custom='{"contract_end":"2027-02-03","joined":"2026-08-31","bad":"soon"}' WHERE id=$1`, [cid]);
    const before = await live(def({ kind: "date", source: "contact_field", field: "contract_end", offsetDays: -30, time: "09:00", repeat: "none" }, [step("a", "add_tag", { tag: "تجديد" })]));
    const monthly = await live(def({ kind: "date", source: "contact_field", field: "joined", offsetDays: 0, time: "09:00", repeat: "monthly" }, [step("a", "add_tag", { tag: "شهري" })]));
    const bad = await live(def({ kind: "date", source: "contact_field", field: "bad", offsetDays: 0, time: "09:00", repeat: "yearly" }, [step("a", "add_tag", { tag: "x" })]));
    await q(`UPDATE flow SET next_run_at='2027-01-03T05:00:00Z', slot_day='2027-01-02'`);
    await tick(D("2027-01-03T04:00:00Z"));
    expect(await runs(before)).toHaveLength(0);
    await tick(D("2027-01-04T06:00:00Z")); // the server was down on the 3rd: that day is still done, once
    expect(await runs(before)).toHaveLength(1);
    expect(await runs(monthly)).toHaveLength(0);
    for (const d of ["2027-01-31", "2027-02-28", "2027-03-01"]) await tick(zoned(d, "09:01", "Asia/Dubai"));
    expect((await runs(monthly)).map((r) => r.dedupe_key.split(":")[1])).toEqual(["2027-01-31", "2027-02-28"]);
    expect(await runs(bad)).toHaveLength(0);
  });

  it("a timed flow never becomes a bulk campaign", async () => {
    await q(`INSERT INTO contact (company_id, phone, name) SELECT $1, '9715100'||lpad(g::text,5,'0'), 'c' FROM generate_series(1,1005) g`, [CO]);
    const [l] = await q(`INSERT INTO contact_list (company_id, name, query) VALUES ($1,'الكل','view=all') RETURNING id`, [CO]);
    const id = await live(def({ kind: "schedule", freq: "daily", time: "09:00", audience: { kind: "list", listId: l.id } }, [step("a", "send_text", { text: "x" })]));
    await tick(later(25));
    expect(await runs(id)).toHaveLength(0);
    expect(await q(`SELECT 1 FROM notification WHERE title LIKE '%الحملات%'`)).toHaveLength(1);
  });
});

describe("isolation and permissions", () => {
  it("another company sees, runs and is affected by nothing", async () => {
    const id = await live(def({ kind: "event", event: "contact.created" }, [step("a", "add_tag", { tag: "x" })]));
    expect(await svc.listFlows(adm(OTHER_CO))).toEqual([]);
    await expect(svc.getFlow(adm(OTHER_CO), id)).rejects.toThrow("not found");
    await expect(svc.runFlowNow(adm(), id, { contactId: (await q(`INSERT INTO contact (company_id, phone) VALUES ($1,'971500000009') RETURNING id`, [OTHER_CO]))[0].id })).rejects.toThrow("not found");
    await fire("contact.created", { contactId: cid }, OTHER_CO);
    await tick(new Date(), OTHER_CO);
    expect(await runs(id)).toHaveLength(0);
  });
  it("employees cannot read or change flows, whatever the screen shows", async () => {
    await live(def({ kind: "manual" }, [step("a", "add_tag", { tag: "x" })]));
    const agent: Actor = { kind: "user", userId: "agt1", role: "agent", companyId: CO };
    expect(await svc.listFlows(agent)).toEqual([]);
    await expect(svc.createFlow(agent, "x")).rejects.toThrow();
  });
  it("a package without the feature runs nothing", async () => {
    const id = await live(def({ kind: "event", event: "contact.created" }, [step("a", "add_tag", { tag: "x" })]));
    await q(`UPDATE company SET features='{"flows":false}' WHERE id=$1`, [CO]);
    await fire("contact.created", { contactId: cid });
    await tick();
    expect(await runs(id)).toHaveLength(0);
    await q(`UPDATE company SET features='{}' WHERE id=$1`, [CO]);
  });
  it("on closed trial it works only in the platform's own CRM; package parts are switched one by one", async () => {
    const tag = [step("a", "add_tag", { tag: "x" })];
    const id = await live(def({ kind: "event", event: "contact.created" }, tag));
    await q(`UPDATE platform_setting SET value='{"rollout":{"flows":"house"}}' WHERE key='config'`);
    await fire("contact.created", { contactId: cid });
    await tick();
    expect(await runs(id)).toHaveLength(0);
    await q(`UPDATE company SET is_operator=true WHERE id=$1`, [CO]);
    await fire("contact.created", { contactId: cid });
    await tick();
    expect(await runs(id)).toHaveLength(1);
    await q(`UPDATE company SET is_operator=false WHERE id=$1`, [CO]);
    await q(`UPDATE platform_setting SET value='{"rollout":{"flows":"plans"}}' WHERE key='config'`);
    await q(`UPDATE company SET features='{"flows_time":false,"flows_branches":false,"flows_finance":false}' WHERE id=$1`, [CO]);
    await expect(live(def({ kind: "schedule", freq: "daily", time: "09:00", audience: { kind: "tag", tag: "x" } }, [step("i", "if", {}, { conditions: [{ field: "contact.name", op: "set" }] }), step("r", "create_quote", { lines: [{ description: "x", price: "1" }] })]))).rejects.toMatchObject({ issues: [{ code: "not_in_plan" }, { stepId: "i", code: "not_in_plan" }, { stepId: "r", code: "not_in_plan" }] });
    await live(def({ kind: "event", event: "contact.created" }, tag));
    await q(`UPDATE company SET features='{}' WHERE id=$1`, [CO]);
  });
  it("chosen things must belong to the company", async () => {
    const [t] = await q(`INSERT INTO message_template (company_id, name, body_ar) VALUES ($1,'t','x') RETURNING id`, [OTHER_CO]);
    await expect(live(def({ kind: "manual" }, [step("a", "send_template", { templateId: t.id })]))).rejects.toMatchObject({ issues: [{ code: "missing", stepId: "a" }] });
  });
});

