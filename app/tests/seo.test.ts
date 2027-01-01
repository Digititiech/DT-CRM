import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getPool } from "@/db/client";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { READ_NEXT, SITE } from "@/app/site/content";
import { PAGES } from "@/app/site/pages";
import { articleBy, visible } from "@/lib/help";
import { announceChanges } from "@/lib/indexnow";
import { llmsText } from "@/lib/llms";
import { indexNowKey, publicPages } from "@/lib/seo-urls";
import { CONFIG_SCHEMA, DEFAULT_CONFIG, savePlatformSection } from "@/lib/platform/config";
import { brandIcon, shareImage } from "@/lib/brand/images";
import { indexable, publicMeta } from "@/lib/seo";
import { inLang, isPublicPath, LANG_HEADER, SITE_PAGES, sitePath } from "@/lib/seo-paths";
import { proxy } from "@/proxy";
import { appUrl } from "./urls";

let host = "crm.test";
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host }) }));
let locale = "ar";
vi.mock("next-intl/server", () => ({ getLocale: async () => locale, getTranslations: async () => (k: string) => k }));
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
    expect(urls.join(" ")).not.toMatch(/\/legal\/(privacy|terms)/); // no text written yet: those pages do not exist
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
  it("the sales page has its own address: its own map there, the program's here", async () => {
    process.env.SITE_URL = "https://site.test";
    try {
      const cfg = structuredClone(DEFAULT_CONFIG);
      expect(publicPages(cfg, "site")).toEqual([{ ar: "https://site.test/", en: "https://site.test/en" }, ...SITE_PAGES.map((x) => ({ ar: `https://site.test/ar${x}`, en: `https://site.test/en${x}` }))]);
      host = "site.test";
      expect((await sitemap()).map((x) => x.url)).toEqual(["/", "/en", "/ar/pricing", "/en/pricing", "/ar/features", "/en/features", "/ar/integrations", "/en/integrations"].map((x) => `https://site.test${x}`));
      expect((await robots()).sitemap).toBe("https://site.test/sitemap.xml");
      expect(publicPages(cfg, "app").every((p) => p.ar.startsWith("https://crm.test/"))).toBe(true);
    } finally { delete process.env.SITE_URL; host = "crm.test"; }
    expect(publicPages(DEFAULT_CONFIG, "site")).toEqual([]);
  });
  it("the sales site's pages open at their own addresses in both languages, and Caddy lets each one through", () => {
    const go = (p: string) => proxy(new NextRequest(`https://site.test${p}`));
    const caddy = readFileSync("../deploy/Caddyfile", "utf8").split("\n").filter((l) => /^\s*path /.test(l)).join(" ").split(/\s+/);
    for (const p of SITE_PAGES) for (const l of ["ar", "en"]) {
      const r = go(sitePath(p, l));
      expect(r.headers.get("x-middleware-rewrite"), p).toBe(`https://site.test/site${p}`);
      expect(r.headers.get(`x-middleware-request-${LANG_HEADER}`)).toBe(l);
      expect(existsSync(`src/app/site${p}/page.tsx`)).toBe(true);
      expect(caddy.includes(sitePath(p, l)) || (l === "ar" && caddy.includes("/ar/*")), sitePath(p, l)).toBe(true);
    }
    expect(go("/ar").headers.get("x-middleware-rewrite")).toBe("https://site.test/site");
    expect(go("/ar/contacts").headers.get("x-middleware-next")).toBe("1"); // no such page: 404 here, no trip to the program
  });
  it("each page of the sales site names its own address, and no two share a title or description", async () => {
    process.env.SITE_URL = "https://site.test";
    try {
      const seen: string[] = [];
      for (const l of ["ar", "en"] as const) for (const p of SITE_PAGES) {
        locale = l;
        const m = await publicMeta(p, { ...PAGES[l][p].meta, site: true });
        expect(m.alternates).toMatchObject({ canonical: `https://site.test/${l}${p}`, languages: { ar: `https://site.test/ar${p}`, en: `https://site.test/en${p}` } });
        seen.push(PAGES[l][p].meta.title, PAGES[l][p].meta.description);
      }
      locale = "ar";
      expect((await publicMeta("/", { site: true })).alternates?.canonical).toBe("https://site.test/"); // also what /ar answers
      for (const l of ["ar", "en"] as const) seen.push(SITE[l].meta.title, SITE[l].meta.description);
      expect(new Set(seen).size).toBe(seen.length);
    } finally { delete process.env.SITE_URL; locale = "ar"; }
  });
  it("the assistants' crawlers are let in by name, and not into private addresses", async () => {
    const r = (await robots()).rules as { userAgent: string[]; disallow: string[] };
    for (const n of ["OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Google-Extended", "PerplexityBot", "Bingbot"]) expect(r.userAgent).toContain(n);
    expect(r.disallow).toEqual(["/api/", "/demo/", "/switch/"]);
  });
  it("llms.txt tells what the pages tell, and no platform-only article", async () => {
    const short = (await llmsText(false))!, full = (await llmsText(true))!;
    for (const x of SITE.en.faq.items) expect(short).toContain(x.a);
    for (const a of visible(true).filter((x) => x.platform)) expect(full).not.toContain(`/help/${a.slug}`);
    expect(full).not.toMatch(/\]\(help:|\[\[/);
    await savePlatformSection(admin, "seo", { ...DEFAULT_CONFIG.seo, index: false });
    expect(await llmsText(true)).toBeNull();
  });
  it("tells IndexNow once per change, and only for an address that already answers", async () => {
    await getPool().query(`DELETE FROM platform_setting WHERE key = 'indexnow'`);
    const posts: { host: string; urlList: string[] }[] = [];
    let up = false;
    const net = (async (u: string, init?: RequestInit) => {
      if (!init?.method) return new Response(up ? indexNowKey() : "parked page");
      posts.push(JSON.parse(String(init.body)));
      return new Response("", { status: 202 });
    }) as typeof fetch;
    await expect(announceChanges(undefined, net)).rejects.toThrow(/key/);
    expect(posts).toHaveLength(0);
    up = true;
    expect(await announceChanges(undefined, net)).toBeGreaterThanOrEqual(100);
    expect(await announceChanges(undefined, net)).toBe(0);
    expect(posts.map((p) => p.host)).toEqual(["crm.test"]);
    await getPool().query(`DELETE FROM platform_setting WHERE key = 'indexnow'`);
  });
});

describe("the sales page's words", () => {
  const flat = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(flat) : []);
  const shape = (v: unknown): unknown => (Array.isArray(v) ? v.map(shape) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);
  it("says the same in both languages, never promises the company's own server, and every screen exists", () => {
    expect(shape(SITE.en)).toEqual(shape(SITE.ar));
    expect(flat(SITE.en).filter((t) => t !== SITE.en.nav.lang).join(" ")).not.toMatch(/[\u0600-\u06ff]/);
    expect(flat(SITE).join(" ")).not.toMatch(/your own server|خادمك|سيرفرك/);
    for (const l of ["ar", "en"] as const) for (const x of SITE[l].story) if ("shot" in x && x.shot) for (const f of [`${x.shot.name}-${l}`, `${x.shot.name}-m-${l}`]) expect(existsSync(`public/site/${f}.webp`), f).toBe(true);
    expect(shape(PAGES.en)).toEqual(shape(PAGES.ar));
    expect(flat(PAGES.en).join(" ")).not.toMatch(/[\u0600-\u06ff]/);
    expect(flat(PAGES).join(" ")).not.toMatch(/your own server|خادمك|سيرفرك/);
    for (const l of ["ar", "en"] as const) for (const p of SITE_PAGES) for (const x of PAGES[l][p].sections) {
      if (x.shot) for (const f of [`${x.shot.name}-${l}`, `${x.shot.name}-m-${l}`]) expect(existsSync(`public/site/${f}.webp`), f).toBe(true);
      if (x.link?.href.startsWith("/help/")) expect(articleBy(x.link.href.slice(6), false), x.link.href).toBeTruthy();
    }
    for (const slug of READ_NEXT) expect(articleBy(slug, false), slug).toBeTruthy();
  });
});

describe("settings and pictures", () => {
  it("the sign-in page keeps the logo, the support and legal links and the first-run setup", () => {
    const f = readFileSync("src/app/login/layout.tsx", "utf8");
    for (const x of ["<BrandProvider", "<PlatformFooter", 'redirect("/setup")']) expect(f).toContain(x);
  });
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
