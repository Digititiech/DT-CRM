import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { SITE } from "@/app/site/content";
import { PAGES } from "@/app/site/pages";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";
import { visible } from "@/lib/help";
import { getPlatformConfig } from "@/lib/platform/config";
import { getPlans } from "@/lib/platform/plans";
import { indexNowKey, publicPages } from "@/lib/seo-urls";

const KEY = "indexnow";

/** Worker step: when the words of the public pages changed since last time, tells search engines to come and read them. */
export async function announceChanges(db: Db = getDb(), send: typeof fetch = fetch) {
  const cfg = await getPlatformConfig(db);
  const hosts = (["site", "app"] as const).map((h) => publicPages(cfg, h).flatMap((p) => [p.ar, p.en])).filter((u) => u.length);
  if (!hosts.length) return 0;
  const hash = createHash("sha256").update(JSON.stringify([hosts, SITE, PAGES, visible(false).map((a) => [a.ar, a.en]), cfg.seo, cfg.legal, await getPlans(db)])).digest("hex");
  const [cur] = await db.select().from(s.platformSetting).where(eq(s.platformSetting.key, KEY));
  if ((cur?.value as { hash?: string } | undefined)?.hash === hash) return 0;
  const key = indexNowKey();
  let sent = 0;
  for (const urlList of hosts) {
    const u = new URL(urlList[0]);
    // An address that does not reach us yet (DNS not moved) is tried again next time, not announced.
    const proof = await send(`${u.origin}/${key}.txt`, { signal: AbortSignal.timeout(15_000) });
    if (!proof.ok || (await proof.text()).trim() !== key) throw new Error(`${u.host} does not answer with our key yet`);
    const r = await send("https://api.indexnow.org/indexnow", { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify({ host: u.host, key, keyLocation: `${u.origin}/${key}.txt`, urlList }), signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`IndexNow answered ${r.status} for ${u.host}`);
    sent += urlList.length;
  }
  const value = { hash, at: new Date().toISOString(), sent };
  await db.insert(s.platformSetting).values({ key: KEY, value }).onConflictDoUpdate({ target: s.platformSetting.key, set: { value, updatedAt: new Date() } });
  return sent;
}
