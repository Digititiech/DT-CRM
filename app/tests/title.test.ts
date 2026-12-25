import { describe, it, expect } from "vitest";
import { buildTitle, localPhone } from "../src/lib/work/title";

const base = {
  contact: { phone: "971501551570", name: "مريم", email: null, custom: { nationality: "UAE" } },
  fields: [{ key: "priority", labelAr: "الأولوية", labelEn: "Priority", type: "select" as const, options: [{ value: "m", labelAr: "متوسط", labelEn: "Medium" }] }],
  data: { priority: "m" },
  ref: 4182,
  typeName: "طلب مبيعات",
  stageName: "جديد",
  createdAt: new Date("2026-12-24T11:33:00Z"), // 15:33 in Dubai
};

describe("card title templates", () => {
  it("builds the GoHighLevel-style title", () => {
    expect(buildTitle({ ...base, template: "{phone} | {field.priority} | {created}" })).toBe("0501551570 | Medium | 24/12/2026@15:33");
  });
  it("drops empty parts and reads customer fields", () => {
    expect(buildTitle({ ...base, data: {}, template: "{name} | {field.priority} | {contact.nationality} | {ref}" })).toBe("مريم | UAE | #4182");
  });
  it("local phone form only for UAE numbers", () => {
    expect(localPhone("971501551570")).toBe("0501551570");
    expect(localPhone("96891234567")).toBe("+96891234567");
  });
});
