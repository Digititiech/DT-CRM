import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getPool } from "@/db/client";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { visible } from "@/lib/help";
import { CONFIG_SCHEMA, DEFAULT_CONFIG, savePlatformSection } from "@/lib/platform/config";
import { brandIcon, shareImage } from "@/lib/brand/images";
import { indexable } from "@/lib/seo";
import { inLang, isPublicPath, LANG_HEADER } from "@/lib/seo-paths";
import { proxy } from "@/proxy";
import { appUrl } from "./urls";

process.env.DATABASE_URL = appUrl;
const admin = { platformRole: "admin" };
beforeEach(async () => {
  process.env.BETTER_AUTH_URL = "https://crm.test";
  await getPool().query(`DELETE FROM platform_setting WHERE key = 'config'`);
});
afterAll(async () => { await getPool().query(`DELETE FROM platform_setting WHERE key = 'config'`); await getPool().end(); });

describe("search engines see the public pages only", () => {
  it("the sitemap has every public help article in both languages, and nothing private", async () => {
    const urls = (await sitemap()).map((x) => x.url);
    for (const a of visible(false)) for (const l of ["ar", "en"]) expect(urls).toContain(`https://crm.test${inLang(`/help/${a.slug}`, l)}`);
    for (const a of visible(true).filter((x) => x.platform)) expect(urls.join(" ")).not.toContain(`/help/${a.slug}`);
    expect(new Set(urls).size).toBe(urls.length);
    for (const u of urls) expect(isPublicPath(new URL(u).pathname.replace(/^\/en(?=\/)/, "")), u).toBe(true);
    expect(urls.join(" ")).not.toContain("/legal/"); // no text written yet: the page does not exist
  });
  it("can be switched off, and a test site is never offered", async () => {
    expect((await robots()).sitemap).toBe("https://crm.test/sitemap.xml");
    await savePlatformSection(admin, "seo", { ...DEFAULT_CONFIG.seo, index: false });
    expect(await sitemap()).toEqual([]);
    expect(await robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    process.env.BETTER_AUTH_URL = "http://localhost:3000";
    expect(indexable(DEFAULT_CONFIG)).toBe(false);
  });
  it("pages open themselves to search engines only through publicMeta, and only listed ones do", () => {
    const pages = (readdirSync("src/app", { recursive: true }) as string[]).filter((f) => /(page|layout)\.tsx$/.test(f));
    const open = pages.filter((f) => readFileSync(join("src/app", f), "utf8").match(/publicMeta\(["`]/)).map((f) => "/" + f.split(sep).slice(0, -1).join("/"));
    expect(open.length).toBeGreaterThan(4);
    for (const p of open) expect(isPublicPath(p), p).toBe(true);
    expect(readFileSync("src/app/layout.tsx", "utf8")).toContain("robots: { index: false, follow: false }");
    for (const f of pages) expect(readFileSync(join("src/app", f), "utf8"), f).not.toMatch(/index: true/);
  });
  it("/en opens public pages in English and nothing else", () => {
    const go = (p: string) => proxy(new NextRequest(`https://crm.test${p}`));
    const r = go("/en/help/forms?q=1");
    expect(r.headers.get("x-middleware-rewrite")).toBe("https://crm.test/help/forms?q=1");
    expect(r.headers.get(`x-middleware-request-${LANG_HEADER}`)).toBe("en");
    expect(go("/en/contacts").headers.get("location")).toBe("https://crm.test/contacts");
    expect(go("/en").headers.get("location")).toBe("https://crm.test/");
  });
});

describe("settings and pictures", () => {
  it("takes a verification code alone or inside its whole tag, and refuses anything else", () => {
    const g = (google: string) => CONFIG_SCHEMA.seo.safeParse({ ...DEFAULT_CONFIG.seo, google });
    expect(g('<meta name="google-site-verification" content="abc_-123" />').data?.google).toBe("abc_-123");
    expect(g("abc_-123").data?.google).toBe("abc_-123");
    expect(g('"><script>').success).toBe(false);
  });
  it("makes the icon and the share picture even with no logo saved", async () => {
    const size = (b: Buffer) => [b.readUInt32BE(16), b.readUInt32BE(20)];
    expect(size(await brandIcon(48))).toEqual([48, 48]);
    for (const l of ["ar", "en"] as const) {
      const img = await shareImage(l);
      expect(size(img)).toEqual([1200, 630]);
      expect(img.length).toBeLessThan(300_000); // WhatsApp skips heavy previews
    }
  });
});
