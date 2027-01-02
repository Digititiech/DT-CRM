import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { appDb, CO, OTHER_CO, ownerDb, resetData } from "./helpers";
import * as s from "../src/db/schema";
import { checkConnections } from "../src/lib/monitor/connections";
import type { MessagingProvider } from "../src/lib/messaging/types";

const app = appDb();
const owner = ownerDb();
let loggedIn = true;
const fake = { getStatus: async () => ({ connected: loggedIn, loggedIn }) } as unknown as MessagingProvider;

beforeEach(async () => {
  await resetData(owner.pool);
  await owner.db.insert(s.user).values({ id: "boss", name: "boss", email: "b@x.test", role: "admin" });
  await owner.db.insert(s.whatsappNumber).values({ phone: "971500000001", label: "مبيعات", type: "sales", deviceId: "d1", status: "connected" });
});
afterAll(async () => {
  await app.pool.end();
  await owner.pool.end();
});

const alerts = async () => (await owner.db.select().from(s.notification).where(eq(s.notification.userId, "boss"))).map((n) => n.kind);

describe("connection monitor", () => {
  it("alerts admins once when a number goes down, and when it comes back", async () => {
    loggedIn = false;
    expect(await checkConnections(fake, app.db)).toHaveLength(1);
    expect(await checkConnections(fake, app.db)).toHaveLength(0); // no repeat alert
    expect(await alerts()).toEqual(["number_disconnected"]);
    loggedIn = true;
    await checkConnections(fake, app.db);
    expect((await alerts()).sort()).toEqual(["number_disconnected", "number_reconnected"]);
  });

  it("a phone linked in two companies: the second number keeps working without it, and every company is still watched", async () => {
    // Both companies get the clash, so whichever is checked first, the other comes after it.
    const add = async (companyId: string, deviceId: string, phone: string | null, status = "connected") => (await owner.db.insert(s.whatsappNumber).values({ companyId, phone, label: deviceId, type: "sales", deviceId, status }).returning({ id: s.whatsappNumber.id }))[0].id;
    const twinThere = await add(OTHER_CO, "twin-there", null, "connecting"), downThere = await add(OTHER_CO, "z-down-there", "971500000009");
    await add(OTHER_CO, "holds-there", "971500000005");
    const twinHere = await add(CO, "twin-here", null, "connecting"), downHere = await add(CO, "z-down-here", "971500000008");
    const phones: Record<string, string> = { d1: "971500000001", "holds-there": "971500000005", "twin-there": "971500000001", "twin-here": "971500000005" };
    const provider = { getStatus: async (d: string) => ({ connected: !d.startsWith("z-"), loggedIn: !d.startsWith("z-"), phone: phones[d] }) } as unknown as MessagingProvider;
    const changed = await checkConnections(provider, app.db);
    expect(new Map(changed.map((c) => [c.id, c.to]))).toEqual(new Map([[twinThere, "connected"], [twinHere, "connected"], [downThere, "disconnected"], [downHere, "disconnected"]]));
    const rows = await owner.db.select({ id: s.whatsappNumber.id, phone: s.whatsappNumber.phone }).from(s.whatsappNumber);
    expect(rows.filter((r) => r.id === twinThere || r.id === twinHere).map((r) => r.phone)).toEqual([null, null]);
  });
});
