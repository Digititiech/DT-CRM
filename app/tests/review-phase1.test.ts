import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { appDb, ownerDb, resetData, CO } from "./helpers";
import { catchUpSince, syncState } from "../src/lib/inbox/sync";
import { catchUpNumber } from "../src/lib/inbox/history";
import { ingestEvent } from "../src/lib/inbox/ingest";
import { withActor, withSystem } from "../src/db/client";
import { createCampaign, launchSummary, previewAudience, previewCampaign } from "../src/lib/campaigns/service";
import { createCompany } from "../src/lib/platform/companies";
import { companyDial, getCompanySettings } from "../src/lib/settings/company";
import { toInternational } from "../src/lib/forms/phone";
import { INTEGRATIONS } from "../src/lib/integrations/catalog";

const app = appDb();
const owner = ownerDb();
const q = async (sql: string, p: unknown[] = []) => (await owner.pool.query(sql, p)).rows;
const admin = { kind: "user" as const, userId: "adm1", role: "admin" as const, companyId: CO };
let num: string;

beforeEach(async () => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
  await resetData(owner.pool);
  await q(`INSERT INTO "user" (id, name, email, role, company_id, email_verified) VALUES ('adm1','Admin','adm@co.test','admin',$1,true) ON CONFLICT DO NOTHING`, [CO]);
  [{ id: num }] = await q(`INSERT INTO whatsapp_number (company_id, label, phone, status, type, device_id) VALUES ($1,'خدمة','971500000099','connected','customer_service','dev-1') RETURNING id`, [CO]);
});
afterAll(async () => {
  const { getPool } = await import("../src/db/client");
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("campaigns start empty", () => {
  it("nothing chosen reaches nobody; the last check counts opted-out and no recorded consent; a changed count is refused", async () => {
    await q(`INSERT INTO contact (company_id, phone, name, dnd, consent) VALUES ($1,'971500000001','a',false,'{"source":"نموذج"}'), ($1,'971500000002','b',false,null), ($1,'971500000003','c',true,null)`, [CO]);
    for (const a of [{}, { tags: [], ownerUserId: null, activeDays: null }, { contactIds: [] }]) expect(await previewAudience(admin, a)).toBe(0);
    await expect(createCampaign(admin, { name: "x", numberId: num, audience: {}, bodyAr: "نص" })).rejects.toThrow(/no customers match/);
    const ids = (await q(`SELECT id FROM contact ORDER BY phone`)).map((r) => r.id);
    // the preview counts the customers page's filter, not everyone
    expect((await previewCampaign(admin, { audience: { contactQuery: "q=a" }, bodyAr: "x", bodyEn: "" })).count).toBe(1);
    expect(await launchSummary(admin, { audience: { contactIds: ids } })).toEqual({ count: 2, noConsent: 1, neverWrote: 2, optedOut: 1 });
    await expect(createCampaign(admin, { name: "x", numberId: num, audience: { contactIds: ids }, bodyAr: "نص", expected: 3 })).rejects.toThrow(/audience changed: 2/);
    expect(await q(`SELECT 1 FROM campaign`)).toHaveLength(0);
  });
  it("a draft may miss its number and message, a launch may not", async () => {
    const d = await createCampaign(admin, { name: "مسودة", numberId: null, audience: { contactIds: [] }, draft: true });
    expect(d.total).toBe(0);
    await expect(createCampaign(admin, { name: "x", numberId: null, audience: { contactQuery: "" }, bodyAr: "نص" })).rejects.toThrow(/linked number/);
  });
});

describe("sync says what really happened", () => {
  it("late after 15 minutes, down when disconnected", () => {
    const now = new Date("2027-01-01T12:00:00Z");
    const ago = (m: number) => new Date(now.getTime() - m * 60_000);
    expect(syncState({ status: "connected", lastSyncAt: ago(5), lastStatusAt: ago(900) }, now)).toBe("ok");
    expect(syncState({ status: "connected", lastSyncAt: ago(16), lastStatusAt: ago(900) }, now)).toBe("late");
    expect(syncState({ status: "connected", lastSyncAt: null, lastStatusAt: ago(2) }, now)).toBe("ok");
    expect(syncState({ status: "logged_out", lastSyncAt: ago(1), lastStatusAt: ago(1) }, now)).toBe("down");
    expect(catchUpSince(ago(15), ago(5), now)).toEqual(ago(15));
    expect(catchUpSince(ago(15), ago(60), now)).toEqual(ago(61));
    expect(catchUpSince(ago(15), ago(5000), now)).toEqual(ago(360));
  });
  it("an arriving message and a finished check move the time; a failed check does not", async () => {
    const at = async () => (await q(`SELECT last_sync_at a FROM whatsapp_number WHERE id=$1`, [num]))[0].a as Date | null;
    const provider = { listChats: async () => ({ chats: [], total: 0 }), listChatMessages: async () => ({ messages: [], total: 0 }) };
    await expect(catchUpNumber(CO, num, { ...provider, listChats: async () => { throw new Error("down"); } } as never, new Date())).rejects.toThrow("down");
    expect(await at()).toBeNull();
    await catchUpNumber(CO, num, provider as never, new Date());
    expect(await at()).not.toBeNull();
    await q(`UPDATE whatsapp_number SET last_sync_at = now() - interval '1 hour'`);
    await withSystem(CO, (tx) => ingestEvent(tx, { type: "message", deviceId: "dev-1", devicePhone: "971500000099", externalId: "m1", contactPhone: "96891234567", fromMe: false, at: new Date(), body: "مرحباً" } as never));
    expect(Date.now() - (await at())!.getTime()).toBeLessThan(60_000);
  });
});

describe("a company works in its country's currency and phone code", () => {
  it("a new company in Oman", async () => {
    const r = await createCompany({ id: "x", platformRole: "admin" }, { name: "Muscat Trading", country: "OM", owner: { name: "O", email: "o@om.test", password: "long-password-1" } }, app.db);
    const a = { kind: "user" as const, userId: r.ownerId, role: "admin" as const, companyId: r.companyId };
    const { region } = await withActor(a, (tx) => getCompanySettings(tx));
    expect([region.country, region.currency, region.timeZone, await withActor(a, companyDial)]).toEqual(["OM", "OMR", "Asia/Muscat", "968"]);
    expect([toInternational("9123 4567", "968"), toInternational("+971501234567", "968"), toInternational("0501234567")]).toEqual(["96891234567", "971501234567", "971501234567"]);
    await q(`DELETE FROM company WHERE id=$1`, [r.companyId]);
  });
});

it("an integration that is not built has no address to open", () => {
  for (const i of INTEGRATIONS) expect(!!i.href, i.key).toBe(i.status !== "soon");
});
