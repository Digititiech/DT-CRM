import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { withActor, withSystem, type Actor } from "@/db/client";
import * as s from "@/db/schema";
import { MANAGED_BY_PLATFORM, resetPassword, updateUser } from "@/lib/admin/users";
import { deleteEmployee } from "@/lib/delete/service";
import { useLink as openLink, issueLink, requestReset } from "@/lib/mail/password-links";
import { PRESETS } from "@/lib/permissions/features";
import * as people from "@/lib/platform/people";
import { deliverPush, subscribePush, unsubscribePush } from "@/lib/push/service";
import { actorOf, loadSessionUser, switchMyCompany } from "@/lib/session";
import { appDb, CO, OTHER_CO, ownerDb, resetData } from "./helpers";
import { appUrl } from "./urls";

process.env.DATABASE_URL = appUrl;
const app = appDb();
const own = ownerDb();
const boss = { id: "boss", platformRole: "admin" as const, platformPermissions: {} };
const THIRD = "00000000-0000-4000-8000-000000000003";

async function session(userId: string) {
  const id = randomUUID();
  await own.db.insert(s.session).values({ id, token: id, userId, expiresAt: new Date(Date.now() + 1e7) });
  return id;
}
const rowsOf = async (email: string) => own.db.select().from(s.user).where(eq(s.user.email, email));
/** An employee of CO with a password, then added to OTHER_CO. */
async function shared() {
  const id = await people.createPerson(boss, { name: "Mona", email: "Mona@x.test", password: "password-one", companies: [{ companyId: CO, role: "admin" }] });
  const sid = await session(id);
  const seat2 = await people.assignCompany(boss, id, { companyId: OTHER_CO, role: "agent", preset: "sales" });
  const p = (await people.getPerson(boss, id))!;
  return { seat1: id, seat2, login: p.login.id, sid };
}

beforeEach(async () => {
  await resetData(own.pool);
  await own.pool.query(`DELETE FROM password_token; DELETE FROM push_subscription`);
  await own.db.insert(s.user).values([
    { id: "boss", name: "Boss", email: "boss@x.test", role: "admin", companyId: null, platformRole: "admin" },
    { id: "adminA", name: "Admin A", email: "a@x.test", role: "admin", companyId: CO },
    { id: "adminB", name: "Admin B", email: "b@x.test", role: "admin", companyId: OTHER_CO },
  ]);
  await own.db.insert(s.contact).values([{ id: "00000000-0000-4000-8000-0000000000a1", name: "Client A", phone: "971500000001", companyId: CO }, { id: "00000000-0000-4000-8000-0000000000b1", name: "Client B", phone: "971500000002", companyId: OTHER_CO }]);
});
afterAll(async () => { await app.pool.end(); await own.pool.end(); });
const A: Actor = { kind: "user", userId: "adminA", role: "admin", companyId: CO };
const B: Actor = { kind: "user", userId: "adminB", role: "admin", companyId: OTHER_CO };

describe("one person in several companies", () => {
  it("keeps a separate employee in each company, one sign-in, and the open session", async () => {
    const x = await shared();
    expect(new Set([x.seat1, x.seat2, x.login]).size).toBe(3);
    const u = (await loadSessionUser(x.login, x.sid))!;
    expect(u).toMatchObject({ id: x.seat1, loginId: x.login, companyId: CO, role: "admin" });
    expect(u.companies.map((c) => c.id).sort()).toEqual([CO, OTHER_CO].sort());
    const acc = await own.db.select().from(s.account);
    expect(acc.map((a) => a.userId)).toEqual([x.login]);
    // A company's own row can never be signed in to directly.
    expect(await loadSessionUser(x.seat1, null)).toBeNull();
    expect((await own.pool.query(`SELECT id FROM login_user WHERE email = 'mona@x.test'`)).rows).toEqual([{ id: x.login }]);
  });

  it("switching changes identity, role, permissions and data; nothing carries over", async () => {
    const x = await shared();
    await switchMyCompany(x.login, x.sid, OTHER_CO);
    const u = (await loadSessionUser(x.login, x.sid))!;
    expect(u).toMatchObject({ id: x.seat2, companyId: OTHER_CO, role: "agent" });
    expect(u.permissions).toEqual(PRESETS.sales);
    const seen = await withActor(actorOf({ ...u, role: "admin" }), (tx) => tx.select({ name: s.contact.name }).from(s.contact));
    expect(seen.map((c) => c.name)).toEqual(["Client B"]);
    // The agent role there is really limited, though they are an admin in the other company.
    expect(await withActor(actorOf(u), (tx) => tx.select().from(s.contact))).toHaveLength(0);
    // The next sign-in opens the company used last.
    const sid2 = await session(x.login);
    expect((await loadSessionUser(x.login, sid2))!.companyId).toBe(OTHER_CO);
  });

  it("refuses companies they are not in, other people's sessions, and stopped companies", async () => {
    const x = await shared();
    await own.db.insert(s.company).values({ id: THIRD, name: "Third", slug: "third" });
    await expect(switchMyCompany(x.login, x.sid, THIRD)).rejects.toThrow("forbidden");
    await expect(switchMyCompany("adminA", x.sid, OTHER_CO)).rejects.toThrow("forbidden");
    const theirs = await session("adminA");
    await expect(switchMyCompany(x.login, theirs, OTHER_CO)).rejects.toThrow("forbidden");
    // A tampered session value does not open the third company either.
    await own.db.update(s.session).set({ activeCompanyId: THIRD }).where(eq(s.session.id, x.sid));
    expect((await loadSessionUser(x.login, x.sid))!.companyId).not.toBe(THIRD);
    // One company stops: they work in the other; both stop: the blocked page.
    await own.db.update(s.company).set({ status: "suspended" }).where(eq(s.company.id, CO));
    expect(await loadSessionUser(x.login, x.sid)).toMatchObject({ companyId: OTHER_CO, companies: [] });
    await own.db.update(s.company).set({ status: "paused" }).where(eq(s.company.id, OTHER_CO));
    expect(await loadSessionUser(x.login, x.sid)).toMatchObject({ companyId: null, companyBlocked: "suspended" });
  });

  it("a company sees only its own row of them, and cannot take over their account", async () => {
    const x = await shared();
    const seenByA = await withActor(A, (tx) => tx.select({ id: s.user.id }).from(s.user));
    expect(seenByA.map((u) => u.id)).toEqual(expect.arrayContaining([x.seat1]));
    expect(seenByA.map((u) => u.id)).not.toEqual(expect.arrayContaining([x.seat2]));
    expect(seenByA.map((u) => u.id)).not.toEqual(expect.arrayContaining([x.login]));
    await expect(resetPassword(A, x.seat1, "hacked-password")).rejects.toThrow(MANAGED_BY_PLATFORM);
    await expect(updateUser(A, x.seat1, { role: "agent", active: true, email: "evil@x.test" })).rejects.toThrow(MANAGED_BY_PLATFORM);
    await expect(resetPassword(A, x.seat2, "hacked-password")).rejects.toThrow("user not found");
    // Its own side stays its own: role and switching them off here do not touch the other company.
    await updateUser(B, x.seat2, { role: "agent", active: false });
    const u = (await loadSessionUser(x.login, x.sid))!;
    expect(u).toMatchObject({ companyId: CO, companies: [] });
  });

  it("a company admin cannot reset a platform account's password or lock it out", async () => {
    await own.db.update(s.user).set({ companyId: CO }).where(eq(s.user.id, "boss"));
    await expect(resetPassword(A, "boss", "hacked-password")).rejects.toThrow(MANAGED_BY_PLATFORM);
    await expect(updateUser(A, "boss", { role: "agent", active: false })).rejects.toThrow(MANAGED_BY_PLATFORM);
  });

  it("leaving a company: with one left they are an ordinary employee again; the last one removes the account", async () => {
    const x = await shared();
    await deleteEmployee(B, x.seat2, "حذف");
    const rows = await rowsOf("mona@x.test");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: x.seat1, loginUserId: null, active: true, companyId: CO });
    expect((await loadSessionUser(x.seat1, x.sid))!).toMatchObject({ id: x.seat1, companyId: CO, companies: [] });
    await resetPassword(A, x.seat1, "a-new-password"); // that company manages them fully again
    await deleteEmployee(people.actorIn(boss, CO), x.seat1, "حذف");
    expect(await rowsOf("mona@x.test")).toHaveLength(0);
  });

  it("purging a company frees an address nobody uses any more", async () => {
    const x = await shared();
    await own.db.delete(s.company).where(eq(s.company.id, CO));
    await own.db.delete(s.company).where(eq(s.company.id, OTHER_CO));
    await people.settleLogin(x.login);
    expect(await rowsOf("mona@x.test")).toHaveLength(0);
  });
});

describe("adding and managing people", () => {
  it("creates someone in two companies at once, invited: one link, one password, both companies", async () => {
    const id = await people.createPerson(boss, { name: "Zed", email: "zed@x.test", password: "password-one", phone: "+968 9000 0000", companies: [{ companyId: CO, role: "agent", preset: "sales" }, { companyId: OTHER_CO, role: "admin" }] });
    const p = (await people.getPerson(boss, id))!;
    expect(p.login.companyId).toBeNull();
    expect(p.seats.map((x) => [x.companyId, x.row.role, x.row.phone])).toEqual([[CO, "agent", "96890000000"], [OTHER_CO, "admin", "96890000000"]]);
    expect(p.seats[0].row.permissions).toEqual(PRESETS.sales);
    const { token } = await issueLink(p.login.id, "reset");
    await openLink(token, "password-two");
    expect(await own.db.select().from(s.account)).toHaveLength(1);
    await requestReset("zed@x.test");
    const t = await own.pool.query(`SELECT DISTINCT user_id FROM password_token`);
    expect(t.rows).toEqual([{ user_id: p.login.id }]);
  });

  it("an invited person added to a second company stays invited until they choose a password", async () => {
    await own.db.insert(s.user).values({ id: "inv", name: "Inv", email: "inv@x.test", role: "agent", companyId: CO, active: false });
    await people.assignCompany(boss, "inv", { companyId: OTHER_CO, role: "agent" });
    const p = (await people.getPerson(boss, "inv"))!;
    expect(p.login.active).toBe(false);
    const { token } = await issueLink(p.login.id, "invite");
    await openLink(token, "password-one");
    expect((await loadSessionUser(p.login.id, null))!.companies).toHaveLength(2);
  });

  it("someone switched off by their company does not come back there when added elsewhere", async () => {
    const id = await people.createPerson(boss, { name: "Off", email: "off@x.test", password: "password-one", companies: [{ companyId: CO, role: "agent" }] });
    await updateUser(A, id, { role: "agent", active: false });
    await people.assignCompany(boss, id, { companyId: OTHER_CO, role: "agent" });
    const p = (await people.getPerson(boss, id))!;
    expect(await loadSessionUser(p.login.id, null)).toMatchObject({ companyId: OTHER_CO, companies: [] });
  });

  it("respects the package limit, repeats, taken emails and the demo account", async () => {
    const id = await people.createPerson(boss, { name: "One", email: "one@x.test", password: "password-one", companies: [{ companyId: CO, role: "agent" }] });
    await expect(people.assignCompany(boss, id, { companyId: CO, role: "agent" })).rejects.toThrow("من قبل");
    await expect(people.createPerson(boss, { name: "Two", email: "ONE@x.test", companies: [{ companyId: CO, role: "agent" }] })).rejects.toThrow("له حساب");
    await own.db.update(s.company).set({ limits: { users: 1 } }).where(eq(s.company.id, OTHER_CO));
    await expect(people.assignCompany(boss, id, { companyId: OTHER_CO, role: "agent" })).rejects.toThrow("حد الموظفين");
    expect((await rowsOf("one@x.test"))[0].loginUserId).toBeNull(); // nothing half done
    await own.db.insert(s.company).values({ id: THIRD, name: "Demo", slug: "demo", isDemo: true });
    await expect(people.assignCompany(boss, id, { companyId: THIRD, role: "agent" })).rejects.toThrow("التجريبي");
  });

  it("details, password and main switch apply everywhere; two-step codes move with the sign-in", async () => {
    const x = await shared();
    await people.updatePerson(boss, x.seat2, { name: "Mona K", email: "mk@x.test", phone: "96891111111", active: true });
    expect((await rowsOf("mk@x.test")).map((r) => r.name)).toEqual(["Mona K", "Mona K", "Mona K"]);
    await expect(people.updatePerson(boss, x.login, { name: "M", email: "a@x.test", active: true })).rejects.toThrow("already has an account");
    const sid = await session(x.login);
    await people.resetPersonPassword(boss, x.seat1, "brand-new-pass");
    expect(await loadSessionUser(x.login, sid)).not.toBeNull();
    expect(await own.db.select().from(s.session).where(eq(s.session.userId, x.login))).toHaveLength(0);
    await people.updatePerson(boss, x.login, { name: "Mona K", email: "mk@x.test", active: false });
    expect(await loadSessionUser(x.login, null)).toBeNull();
  });

  it("only the platform admin may; subscriber staff never get platform access", async () => {
    const x = await shared();
    const staff = { id: "s1", platformRole: "staff" as const, platformPermissions: { "companies.edit": true, "companies.enter": true } };
    for (const by of [staff, { id: "adminA", platformRole: null }]) {
      await expect(people.listPeople(by)).rejects.toThrow("forbidden");
      await expect(people.getPerson(by, x.login)).rejects.toThrow("forbidden");
      await expect(people.assignCompany(by, "adminB", { companyId: CO, role: "admin" })).rejects.toThrow("forbidden");
      await expect(people.resetPersonPassword(by, "boss", "hacked-password")).rejects.toThrow("forbidden");
      expect(() => people.actorIn(by, CO)).toThrow("forbidden");
    }
    await expect(people.setPlatformAccess(boss, x.login, { role: "admin", perms: {} })).rejects.toThrow("فريق المنصة");
    await expect(people.updatePerson(boss, "boss", { name: "B", email: "boss@x.test", active: false })).rejects.toThrow("تعطيل حسابك");
  });

  it("a platform team member can also work in companies, with that company's role unless visiting as the platform", async () => {
    const id = await people.createPerson(boss, { name: "Sam", email: "sam@x.test", password: "password-one", platform: { role: "staff", perms: { "companies.enter": true } }, companies: [{ companyId: CO, role: "agent" }] });
    const sid = await session(id);
    const u = (await loadSessionUser(id, sid))!;
    expect(u).toMatchObject({ loginId: id, companyId: CO, role: "agent", platformRole: "staff", actingAsPlatform: false });
    expect(u.id).not.toBe(id);
    await own.db.update(s.session).set({ activeCompanyId: OTHER_CO }).where(eq(s.session.id, sid));
    expect(await loadSessionUser(id, sid)).toMatchObject({ id, companyId: OTHER_CO, role: "admin", actingAsPlatform: true });
    await people.setPlatformAccess(boss, id, { role: "none", perms: {} });
    const [only] = await rowsOf("sam@x.test");
    expect(only).toMatchObject({ companyId: CO, platformRole: null, loginUserId: null });
  });

  it("lists each person once with all their companies, and filters", async () => {
    await shared();
    await own.db.insert(s.company).values({ id: THIRD, name: "Demo", slug: "demo", isDemo: true });
    await own.db.insert(s.user).values({ id: "demoU", name: "Demo user", email: "demo@x.test", companyId: THIRD });
    const all = await people.listPeople(boss);
    expect(all.map((p) => p.email).sort()).toEqual(["a@x.test", "b@x.test", "boss@x.test", "mona@x.test"]);
    expect(all.find((p) => p.email === "mona@x.test")!.seats).toHaveLength(2);
    expect((await people.listPeople(boss, { type: "multi" })).map((p) => p.name)).toEqual(["Mona"]);
    expect((await people.listPeople(boss, { company: OTHER_CO })).map((p) => p.name).sort()).toEqual(["Admin B", "Mona"]);
    expect((await people.listPeople(boss, { type: "platform" })).map((p) => p.name)).toEqual(["Boss"]);
    expect((await people.listPeople(boss, { q: "MON" })).map((p) => p.name)).toEqual(["Mona"]);
    expect(await people.listPeople(boss, { q: "%" })).toHaveLength(0);
    expect((await people.listPeople(boss, { status: "active" })).map((p) => p.name)).toEqual(["Mona"]);
    expect((await people.listPeople(boss, { status: "invited" })).length).toBe(3);
  });
});

describe("phone alerts for someone in several companies", () => {
  it("one device gets alerts of all their companies, named, opening the right company; others are not touched", async () => {
    const x = await shared();
    const me: Actor = { kind: "user", userId: x.seat1, role: "admin", companyId: CO };
    const dev = { endpoint: "https://push.test/1", keys: { p256dh: "p", auth: "a" } };
    await subscribePush(me, dev, "phone");
    await withSystem(OTHER_CO, (tx) => tx.insert(s.notification).values({ userId: x.seat2, kind: "x", title: "New task", link: "/tasks" }));
    const got: string[] = [];
    await deliverPush(OTHER_CO, undefined, { send: async (_, p) => void got.push(p) });
    expect(got).toHaveLength(1);
    expect(JSON.parse(got[0])).toMatchObject({ title: "Other company: New task", link: `/switch/${OTHER_CO}?to=%2Ftasks` });
    // Another person signs in on the same phone: every row of the first one goes.
    await subscribePush(A, dev, "phone");
    expect((await own.pool.query(`SELECT user_id FROM push_subscription`)).rows).toEqual([{ user_id: "adminA" }]);
    await subscribePush(me, dev, "phone");
    await unsubscribePush(me, dev.endpoint);
    expect((await own.db.execute(sql`SELECT count(*)::int AS n FROM push_subscription`)).rows[0].n).toBe(0);
  });
});
