import { describe, it, expect } from "vitest";
import { FEATURES, PRESETS, can, hasExtra, levelOf, sanitizePermissions, type Subject } from "../src/lib/permissions/features";

const agent = (permissions: Subject["permissions"] = {}): Subject => ({ role: "agent", permissions });

describe("permission matrix", () => {
  it("lists every feature once, with Arabic and English labels", () => {
    const keys = FEATURES.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const f of FEATURES) expect(f.labelAr && f.labelEn).toBeTruthy();
    expect(keys.length).toBeGreaterThanOrEqual(21);
  });

  it("an employee with no matrix yet starts from the Sales preset", () => {
    expect(can(agent({}), {}, "inbox", "write")).toBe(true);
    expect(can(agent({}), {}, "reports")).toBe(false);
    expect(hasExtra(agent({}), {}, "work", "close")).toBe(true);
  });

  it("an employee gets exactly what was granted: hidden by default", () => {
    const u = agent({ inbox: { level: "read" }, tasks: { level: "write" } });
    expect(levelOf(u, {}, "inbox")).toBe("read");
    expect(can(u, {}, "inbox", "write")).toBe(false);
    expect(can(u, {}, "tasks", "write")).toBe(true);
    expect(levelOf(u, {}, "reports")).toBe("hidden");
    expect(levelOf(u, {}, "not-a-feature")).toBe("hidden");
  });

  it("export and delete are separate from write", () => {
    const u = agent({ contacts: { level: "write" } });
    expect(can(u, {}, "contacts", "write")).toBe(true);
    expect(hasExtra(u, {}, "contacts", "export")).toBe(false);
    const v = agent({ contacts: { level: "read", extras: { export: true } } });
    expect(hasExtra(v, {}, "contacts", "export")).toBe(true);
    const hidden = agent({ contacts: { level: "hidden", extras: { export: true } } });
    expect(hasExtra(hidden, {}, "contacts", "export")).toBe(false);
  });

  it("admins have everything the company has; managers all but staff, company and API settings", () => {
    const admin: Subject = { role: "admin", permissions: {} };
    const mgr: Subject = { role: "manager", permissions: {} };
    expect(can(admin, {}, "users", "write")).toBe(true);
    expect(levelOf(mgr, {}, "users")).toBe("read");
    expect(can(mgr, {}, "automations", "write")).toBe(true);
    expect(levelOf(admin, { campaigns: false }, "campaigns")).toBe("hidden");
    expect(levelOf(agent({ campaigns: { level: "write" } }), { campaigns: false }, "campaigns")).toBe("hidden");
  });

  it("sanitizes posted matrices and presets only use known features", () => {
    expect(sanitizePermissions({ inbox: { level: "admin" }, tasks: { level: "write", extras: { team: true, x: true } }, foo: { level: "read" } })).toEqual({
      tasks: { level: "write", extras: { team: true } },
    });
    for (const p of Object.values(PRESETS)) expect(sanitizePermissions(p)).toEqual(p);
  });
});
