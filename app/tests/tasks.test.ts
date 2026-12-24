import { describe, it, expect, afterAll, beforeEach, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { appDb, ownerDb, resetData, CO, OTHER_CO } from "./helpers";
import * as s from "../src/db/schema";
import { getPool } from "../src/db/client";
import { createTask, deleteTask, groupOf, listTasks, myOpenCounts, sendTaskReminders, setTaskDone, updateTask } from "../src/lib/tasks/service";

const app = appDb();
const owner = ownerDb();
const ali = { kind: "user", userId: "ali", role: "agent", companyId: CO } as const;
const sara = { kind: "user", userId: "sara", role: "agent", companyId: CO } as const;
const lead = { kind: "user", userId: "sara", role: "agent", companyId: CO, teamTasks: true } as const;
const boss = { kind: "user", userId: "boss", role: "manager", companyId: CO } as const;
const stranger = { kind: "user", userId: "omar", role: "admin", companyId: OTHER_CO } as const;
let aliContact: string, saraContact: string;

beforeAll(() => {
  process.env.DATABASE_URL = app.pool.options.connectionString;
});

beforeEach(async () => {
  await resetData(owner.pool);
  const db = owner.db;
  for (const id of ["ali", "sara", "boss"]) await db.insert(s.user).values({ id, name: id, email: `${id}@x.test` });
  await owner.pool.query(`INSERT INTO "user" (id, name, email, company_id) VALUES ('omar', 'omar', 'omar@x.test', $1)`, [OTHER_CO]);
  [{ id: aliContact }] = await db.insert(s.contact).values({ phone: "971501111111", name: "A", ownerUserId: "ali" }).returning();
  [{ id: saraContact }] = await db.insert(s.contact).values({ phone: "971502222222", name: "S", ownerUserId: "sara" }).returning();
});

afterAll(async () => {
  await getPool().end();
  await app.pool.end();
  await owner.pool.end();
});

describe("tasks", () => {
  it("creates a task for yourself by default and lists it under my tasks", async () => {
    await createTask(ali, { title: "Call back", contactId: aliContact, dueAt: new Date(Date.now() + 3600e3) });
    const mine = await listTasks(ali, "mine");
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ title: "Call back", assigneeUserId: "ali", contactName: "A", source: "manual" });
  });

  it("assigning to a colleague notifies them and shows under 'created for others'", async () => {
    await createTask(ali, { title: "Send contract", assigneeUserId: "sara" });
    expect(await listTasks(ali, "created")).toHaveLength(1);
    expect(await listTasks(sara, "mine")).toHaveLength(1);
    const n = await owner.db.select().from(s.notification).where(eq(s.notification.userId, "sara"));
    expect(n.map((x) => x.kind)).toEqual(["task.assigned"]);
  });

  it("agents cannot see others' tasks; managers and team-task holders can", async () => {
    await createTask(sara, { title: "Private" });
    expect(await listTasks(ali, "team")).toHaveLength(0);
    expect(await listTasks(boss, "team")).toHaveLength(1);
    await createTask(ali, { title: "Ali's" });
    expect((await listTasks(lead, "team")).map((t) => t.title).sort()).toEqual(["Ali's", "Private"]);
  });

  it("cannot link a task to a customer you cannot see", async () => {
    await expect(createTask(ali, { title: "x", contactId: saraContact })).rejects.toThrow();
  });

  it("companies never see each other's tasks", async () => {
    await createTask(boss, { title: "Ours" });
    expect(await listTasks(stranger, "team")).toHaveLength(0);
    await expect(createTask(stranger, { title: "x", assigneeUserId: "ali" })).rejects.toThrow(/unknown assignee/);
  });

  it("done tells the creator, and moves the task to the done view", async () => {
    const t = await createTask(ali, { title: "Do it", assigneeUserId: "sara" });
    await setTaskDone(sara, t.id, true);
    expect(await listTasks(sara, "mine")).toHaveLength(0);
    expect(await listTasks(sara, "done")).toHaveLength(1);
    const n = await owner.db.select().from(s.notification).where(eq(s.notification.userId, "ali"));
    expect(n.map((x) => x.kind)).toEqual(["task.done"]);
    await setTaskDone(sara, t.id, false);
    expect(await listTasks(sara, "mine")).toHaveLength(1);
  });

  it("only the creator or a manager can delete", async () => {
    const t = await createTask(ali, { title: "Mine", assigneeUserId: "sara" });
    await expect(deleteTask(sara, t.id)).rejects.toThrow(/not found/);
    await deleteTask(ali, t.id);
    expect(await listTasks(boss, "team")).toHaveLength(0);
  });

  it("reminders fire once, and again only after the due time changes", async () => {
    const due = new Date(Date.now() + 20 * 60e3);
    const t = await createTask(ali, { title: "Soon", dueAt: due, remindMinutes: 30 });
    await createTask(ali, { title: "Later", dueAt: new Date(Date.now() + 5 * 3600e3), remindMinutes: 30 });
    expect(await sendTaskReminders(CO)).toBe(1);
    expect(await sendTaskReminders(CO)).toBe(0);
    await updateTask(ali, t.id, { title: "Soon", dueAt: new Date(due.getTime() + 60e3), remindMinutes: 30 });
    expect(await sendTaskReminders(CO)).toBe(1);
    expect(await sendTaskReminders(OTHER_CO)).toBe(0);
  });

  it("rejects a reminder without a due time and empty titles", async () => {
    await expect(createTask(ali, { title: "x", remindMinutes: 10 })).rejects.toThrow(/reminder/);
    await expect(createTask(ali, { title: "  " })).rejects.toThrow(/title/);
  });

  it("counts open and late tasks for the badge", async () => {
    await createTask(ali, { title: "late", dueAt: new Date(Date.now() - 60e3) });
    await createTask(ali, { title: "open" });
    expect(await myOpenCounts(ali)).toEqual({ open: 2, late: 1 });
  });

  it("groups by Dubai day", () => {
    const now = new Date("2026-12-24T18:00:00Z"); // 22:00 in Dubai
    expect(groupOf(new Date("2026-12-24T17:00:00Z"), now)).toBe("late");
    expect(groupOf(new Date("2026-12-24T19:30:00Z"), now)).toBe("today"); // 23:30 Dubai
    expect(groupOf(new Date("2026-12-24T20:30:00Z"), now)).toBe("upcoming"); // 00:30 next day
    expect(groupOf(null, now)).toBe("someday");
  });
});
