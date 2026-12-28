import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { loadFile } from "@/lib/files/store";
import { getPlatformConfig } from "@/lib/platform/config";

/** Pictures made from the logo saved in Platform → Settings, so changing it there changes them all. */
const pub = (f: string) => readFile(path.join(process.cwd(), "public", f));
/** The sales page's own picture: its first message, with the logo on the white card left for it. */
export const siteImage = (lang: "ar" | "en") =>
  made(`site-${lang}`, async (logo) => {
    const art = await fit(logo, 180, 92);
    const m = await sharp(art).metadata();
    const x = lang === "ar" ? 914 : 56;
    return sharp(await pub(`brand/og-site-${lang}.png`)).composite([{ input: art, left: x + Math.round((230 - m.width!) / 2), top: 448 + Math.round((138 - m.height!) / 2) }]).png({ palette: true, quality: 92 }).toBuffer();
  });
const cache = new Map<string, Buffer>();

async function made(kind: string, make: (logo: Buffer) => Promise<Buffer>) {
  const saved = (await getPlatformConfig().catch(() => null))?.brand.logo ?? null;
  const key = `${kind}|${saved ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const logo = (saved && (await loadFile(saved).catch(() => null))) || (await pub("icons/icon-512.png"));
  // A picture that cannot be read must not leave the site without an icon.
  const out = await make(logo).catch(async () => make(await pub("icons/icon-512.png")));
  if (cache.size > 30) cache.clear();
  cache.set(key, out);
  return out;
}
const fit = (logo: Buffer, width: number, height: number) => sharp(logo).trim().resize({ width, height, fit: "inside" }).png().toBuffer();

/** Square icon: the whole logo on white, with a little air. */
export const brandIcon = (size: number) =>
  made(`icon${size}`, async (logo) => {
    const inner = Math.round(size * (size < 64 ? 0.94 : 0.8));
    return sharp({ create: { width: size, height: size, channels: 4, background: "#ffffff" } }).composite([{ input: await fit(logo, inner, inner) }]).png().toBuffer();
  });

/** The 1200×630 picture shown when a link is shared: ready-made words on one side, the logo on the other. */
export const shareImage = (lang: "ar" | "en") =>
  made(`og-${lang}`, async (logo) => {
    const art = await fit(logo, 330, 250);
    const m = await sharp(art).metadata();
    // The white side is 460 px wide: right in Arabic, left in English.
    const left = (lang === "ar" ? 740 : 0) + Math.round((460 - m.width!) / 2);
    return sharp(await pub(`brand/og-${lang}.png`)).composite([{ input: art, left, top: Math.round((630 - m.height!) / 2) }]).png({ palette: true, quality: 92 }).toBuffer();
  });

export const png = (b: Buffer, maxAge = 3600) => new Response(new Uint8Array(b), { headers: { "content-type": "image/png", "cache-control": `public, max-age=${maxAge}`, "x-content-type-options": "nosniff" } });
