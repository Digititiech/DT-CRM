import { describe, it, expect, afterAll, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { appDb, ownerDb, resetData } from "./helpers";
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
});
