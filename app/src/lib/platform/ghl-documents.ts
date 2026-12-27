/**
 * What a company still keeps only as links into GoHighLevel: documents in imported file fields
 * (customers and cards). Read-only: counts them, and tries a sample to learn whether the links
 * open without a GoHighLevel sign-in and how big the files are. No names or links leave here.
 */
import { sql } from "drizzle-orm";
import { getDb, withSystem, type Db } from "@/db/client";

const HOSTS = [/(^|\.)leadconnectorhq\.com$/, /(^|\.)msgsndr\.com$/, /(^|\.)gohighlevel\.com$/, /(^|\.)filesafe\.space$/, /^storage\.googleapis\.com$/, /^firebasestorage\.googleapis\.com$/];
const isGhl = (u: string) => {
  try {
    const x = new URL(u);
    return x.protocol === "https:" && HOSTS.some((h) => h.test(x.hostname));
  } catch {
    return false;
  }
};

export type DocLink = { url: string; size: number | null };

/** File values come as links, lists, or { <id>: { url, meta: { size } } }: take every GoHighLevel link found. */
export function docLinks(value: unknown): DocLink[] {
  const out = new Map<string, number | null>();
  const walk = (v: unknown, size: number | null) => {
    if (typeof v === "string") {
      if (/^[[{]/.test(v.trim())) {
        try {
          return walk(JSON.parse(v), size);
        } catch {}
      }
      for (const u of v.match(/https:\/\/[^\s"',<>\\]+/g) ?? []) if (isGhl(u)) out.set(u, out.get(u) ?? size);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, size));
    else if (v && typeof v === "object") {
      const o = v as { size?: unknown; meta?: { size?: unknown } };
      const own = Number(o.meta?.size ?? o.size);
      Object.values(v).forEach((x) => walk(x, own > 0 ? own : size));
    }
  };
  walk(value, null);
  return [...out].map(([url, size]) => ({ url, size }));
}

export type DocInventory = {
  fields: { of: "contact" | "card"; name: string; records: number; files: number }[];
  records: number;
  files: number;
  knownBytes: number;
  knownSizes: number;
  sample: { tried: number; opened: number; avgBytes: number | null; statuses: Record<string, number> };
};

const SAMPLE = 40;

export async function ghlDocumentInventory(companyId: string, opts: { db?: Db; fetch?: typeof fetch } = {}): Promise<DocInventory> {
  const db = opts.db ?? getDb();
  const get = opts.fetch ?? fetch;
  const rows = await withSystem(
    companyId,
    async (tx) =>
      (
        await tx.execute<{ of: "contact" | "card"; id: string; k: string; v: unknown }>(sql`
          SELECT 'contact' AS of, c.id::text AS id, e.key AS k, e.value AS v FROM contact c, jsonb_each(c.custom) e WHERE e.key LIKE 'ghl:%' AND e.value::text LIKE '%https://%'
          UNION ALL
          SELECT 'card', w.id::text, e.key, e.value FROM work_item w, jsonb_each(w.data) e WHERE e.key LIKE 'ghl:%' AND e.value::text LIKE '%https://%'`)
      ).rows,
    db,
  );
  const fields = new Map<string, DocInventory["fields"][number]>();
  const seen = new Map<string, number | null>(); // a card often repeats its customer's file
  const records = new Set<string>();
  for (const r of rows) {
    const links = docLinks(r.v);
    if (!links.length) continue;
    const key = `${r.of}:${r.k}`;
    const f = fields.get(key) ?? { of: r.of, name: r.k.slice(4), records: 0, files: 0 };
    f.records++;
    f.files += links.length;
    fields.set(key, f);
    records.add(`${r.of}:${r.id}`);
    for (const l of links) seen.set(l.url, seen.get(l.url) ?? l.size);
  }
  const all = [...seen.keys()];
  const step = Math.max(1, Math.floor(all.length / SAMPLE));
  const picked = all.filter((_, i) => i % step === 0).slice(0, SAMPLE);
  const statuses: Record<string, number> = {};
  const sizes: number[] = [];
  let opened = 0;
  for (const url of picked) {
    let status = "error";
    try {
      const res = await get(url, { headers: { range: "bytes=0-0" }, signal: AbortSignal.timeout(15_000) });
      status = String(res.status);
      if (res.ok) {
        opened++;
        const n = Number(res.headers.get("content-range")?.split("/")[1] ?? res.headers.get("content-length"));
        if (n > 1) sizes.push(n);
      }
      await res.body?.cancel();
    } catch {}
    statuses[status] = (statuses[status] ?? 0) + 1;
  }
  const known = [...seen.values()].filter((n): n is number => n !== null);
  return {
    fields: [...fields.values()].sort((a, b) => b.files - a.files),
    records: records.size,
    files: seen.size,
    knownBytes: known.reduce((a, b) => a + b, 0),
    knownSizes: known.length,
    sample: { tried: picked.length, opened, avgBytes: sizes.length ? Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length) : null, statuses },
  };
}

/** Best estimate of the total: known sizes, and the sample's average for the rest. */
export const estimatedBytes = (d: DocInventory) => d.knownBytes + (d.files - d.knownSizes) * (d.sample.avgBytes ?? (d.knownSizes ? d.knownBytes / d.knownSizes : 0));
