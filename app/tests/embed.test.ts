import { describe, it, expect } from "vitest";
import { embedCode } from "../src/lib/forms/embed";

describe("form embed code", () => {
  it("frames the form in embed mode and only trusts height messages from the platform for this form", () => {
    const c = embedCode("https://crm.example.com/f/acme/contact", "contact", 'Contact "us" <now>');
    expect(c).toContain('src="https://crm.example.com/f/acme/contact?embed=1"');
    expect(c).toContain('id="dtcrm-form-contact"');
    expect(c).toContain('e.origin!=="https://crm.example.com"');
    expect(c).toContain('e.data.form!=="contact"');
    expect(c).toContain('title="Contact us now"');
  });
});
