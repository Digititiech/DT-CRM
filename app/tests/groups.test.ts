import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { ownerDb, resetData, CO, appDb } from "./helpers";
import * as s from "../src/db/schema";
import type { MessagingProvider } from "../src/lib/messaging/types";
import { setMessagingForTests } from "../src/lib/messaging";
import { syncGroups, changeMembers, renameGroup, groupDetails } from "../src/lib/inbox/groups";
import { listConversations } from "../src/lib/inbox/service";
import { getPool } from "../src/db/client";

const app = appDb();
const owner = ownerDb();
const calls: unknown[][] = [];
const fake = {
  listGroups: async () => [{ jid: "1203@g.us", name: "عائلة المكتب", count: 2, members: [] }],
  groupInfo: async () => ({ jid: "1203@g.us", name: "عائلة المكتب", count: 2, members: [{ jid: "971500000001@s.whatsapp.net", phone: "971500000001", name: null, admin: true, superAdmin: false }, { jid: "x@lid", phone: "971509990000", name: "سالم", admin: false, superAdmin: false }] }),
  groupParticipants: async (...a: unknown[]) => void calls.push(["members", ...a]),
  groupRename: async (...a: unknown[]) => void calls.push(["rename", ...a]),
} as unknown as MessagingProvider;
const ali = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const sara = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;

beforeEach(async () => {
  calls.length = 0;
  process.env.DATABASE_URL = app.pool.options.connectionString;
  setMessagingForTests(fake);
  await resetData(owner.pool);
  for (const id of ["ali", "sara"]) await owner.db.insert(s.user).values({ id, name: id, email: `${id}@x.test` });
  const [n] = await owner.db.insert(s.whatsappNumber).values({ phone: "971500000001", label: "CS", type: "customer_service", deviceId: "d1", status: "connected" }).returning();
  await owner.db.insert(s.numberHandler).values({ numberId: n.id, userId: "ali" });
});
afterAll(async () => {
  setMessagingForTests(null);
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("WhatsApp groups", () => {
  it("sync lists the number's groups for its team only; members and name are managed through WhatsApp", async () => {
    expect(await syncGroups(ali)).toBe(1);
    const mine = await listConversations(ali, "groups");
    expect(mine.map((c) => c.contactName)).toEqual(["عائلة المكتب"]);
    expect(await listConversations(sara, "groups")).toHaveLength(0);
    expect(await listConversations(ali, "unassigned")).toHaveLength(0); // groups never sit in the unassigned queue
    const id = mine[0].id;
    expect((await groupDetails(ali, id)).iAmAdmin).toBe(true);
    await changeMembers(ali, id, "add", ["+971 50 111 2233"]);
    expect(calls[0]).toEqual(["members", "d1", "1203@g.us", "add", ["971501112233"]]);
    await renameGroup(ali, id, "فريق المبيعات");
    expect((await listConversations(ali, "groups"))[0].contactName).toBe("فريق المبيعات");
    await expect(renameGroup(ali, id, "x".repeat(26))).rejects.toThrow(/1 to 25/);
    await expect(changeMembers(sara, id, "add", ["971501112233"])).rejects.toThrow(/not a group/);
  });
});
