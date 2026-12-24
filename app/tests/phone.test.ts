import { describe, it, expect } from "vitest";
import { formatPhone } from "../src/lib/ui/phone";

describe("formatPhone", () => {
  it("groups Gulf numbers like people write them", () => {
    expect(formatPhone("971501234567")).toBe("+971 50 123 4567");
    expect(formatPhone("96891234567")).toBe("+968 9123 4567");
    expect(formatPhone("639171234567")).toBe("+639 171 234567");
  });
});
