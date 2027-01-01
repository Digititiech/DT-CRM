import { existsSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { articleBy, articleFor, fillBody, headingsOf, label, searchDocs, visible } from "@/lib/help";
import { ARTICLES } from "@/lib/help/articles";
import { PICTURES } from "@/lib/help/pictures";
import { buildIndex, search } from "@/lib/help/search";
import { FEATURES } from "@/lib/permissions/features";
import { near, norm, stem } from "@/lib/text-search";

const LANGS = ["ar", "en"] as const;
const LTR_ONLY = /[\u0600-\u06FF]/;

describe("the help center covers the program (owner's rule: no feature without its explanation)", () => {
  it("every feature in the permission matrix has an article", () => {
    const covered = new Set(ARTICLES.filter((a) => !a.platform).flatMap((a) => a.features ?? []));
    const missing = FEATURES.map((f) => f.key).filter((k) => !covered.has(k));
    expect(missing).toEqual([]);
    for (const k of covered) expect(FEATURES.some((f) => f.key === k), `unknown feature ${k}`).toBe(true);
  });

  it("every page of the app and the console opens an article of its own area", () => {
    const pages = (root: string, prefix: string) =>
      (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith("page.tsx")).map((f) => prefix + "/" + f.split(sep).slice(0, -1).join("/").replace(/\[[^\]]+\]/g, "x")).map((p) => p.replace(/\/$/, "") || "/");
    const all = [...pages(join("src/app/(app)"), ""), ...pages(join("src/app/platform"), "/platform")];
    expect(all.length).toBeGreaterThan(50);
    // The assignment page is only a redirect to the customers page.
    const missing = all.filter((p) => p !== "/assign" && !articleFor(p, true));
    expect(missing).toEqual([]);
  });

  it("addresses in articles exist, and no page belongs to two articles", () => {
    const paths = ARTICLES.flatMap((a) => a.pages ?? []);
    expect(new Set(paths).size).toBe(paths.length);
    expect(new Set(ARTICLES.map((a) => a.slug)).size).toBe(ARTICLES.length);
  });

  it("both languages are complete, with live labels and links that lead somewhere", () => {
    const slugs = new Set(ARTICLES.map((a) => a.slug));
    for (const a of ARTICLES) {
      for (const r of a.related ?? []) expect(slugs.has(r), `${a.slug} → ${r}`).toBe(true);
      expect(headingsOf(fillBody(a.ar.body, "ar")).length, `${a.slug}: same sections in both languages`).toBe(headingsOf(fillBody(a.en.body, "en")).length);
      for (const lang of LANGS) {
        const t = a[lang];
        for (const k of ["title", "summary", "keywords", "body"] as const) expect(t[k].trim(), `${a.slug}.${lang}.${k}`).not.toBe("");
        for (const [, key] of t.body.matchAll(/\[\[([^\]]+)\]\]/g)) {
          const l = label(key, lang);
          expect(l, `${a.slug}.${lang}: [[${key}]]`).toBeTruthy();
          expect(l, `${a.slug}.${lang}: [[${key}]] has a placeholder`).not.toMatch(/\{\w+[,}]/);
        }
        for (const [, to] of t.body.matchAll(/(?<!!\[[^\]]*)\]\(([^)]+)\)/g)) {
          if (to.startsWith("help:")) {
            expect(slugs.has(to.slice(5)), `${a.slug}.${lang} → ${to}`).toBe(true);
            // A public article must not send people to one they cannot open.
            if (!a.platform) expect(ARTICLES.find((x) => x.slug === to.slice(5))!.platform, `${a.slug} → ${to}`).toBeUndefined();
          } else expect(to.startsWith("/")).toBe(true);
        }
        expect(fillBody(t.body, lang)).not.toMatch(/\[\[|^@/m);
        if (lang === "en") expect(t.title + t.summary + t.body, a.slug).not.toMatch(LTR_ONLY);
      }
    }
  });

  it("no markup is left showing: bold in bold, bold in a heading, an unknown picture", () => {
    for (const a of ARTICLES)
      for (const lang of LANGS)
        for (const line of fillBody(a[lang].body, lang).split("\n")) {
          const pic = /^!\[[^\]]+\]\(([a-z-]+)\)$/.exec(line);
          if (pic) {
            expect(PICTURES[pic[1]], `${a.slug}: ${pic[1]}`).toBeTruthy();
            for (const f of [pic[1], `${pic[1]}-m`]) expect(existsSync(`public/help-img/${f}-${lang}.webp`), f).toBe(true);
            continue;
          }
          const rest = line.replace(/\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)/g, "");
          expect(rest, `${a.slug}.${lang}: ${line}`).not.toMatch(/\*\*|`|\]\(/);
          if (/^#{2,3} /.test(line)) expect(line, a.slug).not.toContain("**");
        }
  });

  it("never claims the program runs on the customer's own server", () => {
    for (const a of ARTICLES) expect(a.ar.title + a.ar.summary + a.ar.body).not.toContain("خادمك");
  });
});

describe("who sees what", () => {
  it("platform articles stay with the platform team: lists, search and direct address", () => {
    expect(visible(false).some((a) => a.platform || a.category === "platform")).toBe(false);
    expect(visible(true).some((a) => a.platform)).toBe(true);
    expect(searchDocs("ar", false).some((d) => d.slug.startsWith("platform-"))).toBe(false);
    expect(articleFor("/platform/plans", false)).toBeNull();
    expect(articleFor("/platform/plans", true)).toBe("platform-plans");
  });
  it("a page opens its nearest article", () => {
    expect(articleFor("/", false)).toBe("dashboard");
    expect(articleFor("/start", false)).toBe("first-day");
    expect(articleFor("/notifications", false)).toBe("notifications");
    expect(articleFor("/finance/invoices", false)).toBe("invoices");
    expect(articleFor("/inbox/123", false)).toBe("inbox");
    expect(articleFor("/settings/flows/abc", false)).toBe("flows");
    expect(articleFor("/nowhere", false)).toBeNull();
    expect(articleFor("//evil.example", false)).toBeNull();
  });
});

describe("search", () => {
  const ar = buildIndex(searchDocs("ar", false)), en = buildIndex(searchDocs("en", false));
  const top = (q: string, n = 3, ix = ar) => search(ix, q).slice(0, n).map((h) => h.slug);
  it("finds what people actually type in Arabic", () => {
    for (const [q, slug] of [
      ["كيف اربط رقم واتساب", "link-number"], ["ربط الرقم", "link-number"], ["باركود", "link-number"], ["نسيت كلمة السر", "sign-in"], ["الباسورد", "sign-in"],
      ["الغاء فاتورة", "invoices"], ["فاتوره", "invoices"], ["عرض سعر", "quotes"], ["ايصال", "payments"], ["موظف جديد", "employees"], ["صلاحيات", "employees"],
      ["استيراد اكسل", "import-customers"], ["دمج عميل مكرر", "merge-archive-delete"], ["جروبات", "groups"], ["حظر", "avoid-ban"], ["الرسالة لم ترسل", "message-not-sent"],
      ["ختم", "document-design"], ["الدوام", "company-settings"], ["حملة", "campaigns"], ["فاتورة شهرية تلقائية", "flows"], ["اشعارات الايفون", "install-app"],
      ["mcp", "api"], ["خادم MCP", "integrations"], ["كلود", "api"], ["لوحة التحكم", "dashboard"], ["تخفيض", "quotes"], ["كشف حساب", "invoices"], ["الغاء الاشتراك من الحملات", "campaigns"], ["اكسل", "import-customers"],
      ["من غير الصلاحيات سجل", "audit-log"], ["api", "api"], ["جدولة رسالة", "files-and-scheduling"], ["تقييم جوجل", "complaints-and-ratings"], ["نقل عملاء موظف", "share-and-transfer"],
    ] as const) expect(top(q), q).toContain(slug);
  });
  it("the number-protection article keeps its address, is still found by «حظر», and its title does not scare", () => {
    expect(articleBy("avoid-ban", false)!.ar.title).toBe("حماية رقمك واستمرارية الإرسال");
    expect(top("حظر", 1)).toEqual(["avoid-ban"]);
  });
  it("finds what people type in English", () => {
    for (const [q, slug] of [["link whatsapp number", "link-number"], ["cancel invoice", "invoices"], ["forgot password", "sign-in"], ["import excel", "import-customers"], ["add employee", "employees"], ["stamp", "document-design"], ["webhooks", "webhooks"], ["MCP server", "api"], ["dashboard", "dashboard"], ["unsubscribe", "campaigns"]] as const) expect(top(q, 3, en), q).toContain(slug);
  });
  it("an article's name typed as it is written is the first answer, in both languages", () => {
    for (const a of visible(false)) {
      expect(top(a.ar.title, 1), a.ar.title).toEqual([a.slug]);
      expect(top(a.en.title, 1, en), a.en.title).toEqual([a.slug]);
    }
    const hit = search(ar, "من فتح محادثات غيره")[0];
    expect([hit.slug, hit.heading]).toEqual(["privacy", "من فتح محادثات غيره"]);
  });
  it("forgives a wrong letter, spelling variants and an unfinished word", () => {
    expect(top("فاتوزة")).toContain("invoices");
    expect(top("صلاحي")).toContain("employees");
    expect(top("camapign", 3, en)).toContain("campaigns");
    expect(norm("الفاتورةُ")).toBe(norm("الفاتوره"));
    expect(norm("٢٥")).toBe("25");
    expect(stem(norm("والفواتير"))).toBe(stem(norm("فواتير")));
    expect([near("abcd", "abdc"), near("abcd", "abcde"), near("abcd", "axyd")]).toEqual([true, true, false]);
  });
  it("opens the section that answers, and says nothing for nonsense", () => {
    const hit = search(ar, "رمز QR الشعار لا يظهر")[0];
    expect(hit).toBeTruthy();
    const logo = search(ar, "الشعار لا يظهر").find((h) => h.slug === "document-design")!;
    expect(logo.sectionId).toMatch(/^s\d+$/);
    for (const q of ["", "   ", "زقزقزق", "qwxzvk", "؟؟؟"]) expect(search(ar, q), q).toEqual([]);
  });
});
