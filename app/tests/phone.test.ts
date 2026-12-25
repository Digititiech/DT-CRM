import { describe, it, expect } from "vitest";
import { normalizePhone, splitPhone, countryOf, flag } from "../src/lib/phone/countries";

describe("phone picker", () => {
  it("UAE by default, trunk 0 dropped", () => {
    expect(normalizePhone("050 155 1570")?.digits).toBe("971501551570");
    expect(normalizePhone("501551570")?.digits).toBe("971501551570");
  });
  it("a typed country code wins over the picker", () => {
    expect(normalizePhone("+968 9123 4567", "971")).toMatchObject({ digits: "96891234567", country: { iso: "OM" } });
    expect(normalizePhone("0063 917 123 4567", "971")?.country?.iso).toBe("PH");
    expect(normalizePhone("971501551570", "971")?.digits).toBe("971501551570");
  });
  it("the picked country is used for local numbers", () => {
    expect(normalizePhone("0917 123 4567", "63")?.digits).toBe("639171234567");
  });
  it("rejects junk and splits for editing", () => {
    expect(normalizePhone("12")).toBeNull();
    expect(splitPhone("96891234567")).toMatchObject({ country: { iso: "OM" }, national: "91234567" });
    expect(countryOf("971501551570")?.iso).toBe("AE");
    expect(flag("AE")).toBe("🇦🇪");
  });
  it("a number written with another country's code but no + switches country", () => {
    expect(normalizePhone("96877438303", "971")?.digits).toBe("96877438303");
    expect(normalizePhone("0501234567", "971")?.digits).toBe("971501234567");
    expect(normalizePhone("501234567", "971")?.digits).toBe("971501234567");
  });
});
