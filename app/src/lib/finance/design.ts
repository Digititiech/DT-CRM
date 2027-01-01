import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "@/db/client";
import * as s from "@/db/schema";

/**
 * How a company's printed documents look (quote, invoice, credit note, delivery note, receipt).
 * A ready layout plus the company's own touches. Applied when a document is shown, so a change
 * restyles every document; the document's data (numbers, amounts, parties) never changes.
 */
export const LAYOUTS = ["classic", "modern", "minimal", "formal"] as const;
export const FONTS = ["plex", "cairo", "tajawal", "naskh"] as const;
export type Layout = (typeof LAYOUTS)[number];
export type DocFont = (typeof FONTS)[number];

export const FONT_STACK: Record<DocFont, string> = {
  plex: '"IBM Plex Sans Arabic", "Noto Sans Arabic", system-ui, sans-serif',
  cairo: '"Cairo", "IBM Plex Sans Arabic", system-ui, sans-serif',
  tajawal: '"Tajawal", "IBM Plex Sans Arabic", system-ui, sans-serif',
  naskh: '"Noto Naskh Arabic", "Amiri", serif',
};

export const designSchema = z.object({
  layout: z.enum(LAYOUTS).default("classic"),
  accent: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#0f766e"),
  font: z.enum(FONTS).default("plex"),
  showLogo: z.boolean().default(true),
  showStamp: z.boolean().default(true),
  showSignatures: z.boolean().default(true),
  showLineNumbers: z.boolean().default(true),
  showBank: z.boolean().default(true),
  /** An English title under the Arabic one (فاتورة / Invoice): off until the company asks for it. Older saves held it as "bilingual", on by itself; that is no longer read. */
  englishTitle: z.boolean().default(false),
  footer: z.string().max(400).default(""),
  /** Company stamp or signature image (files store path). */
  stamp: z.string().max(300).default(""),
});
export type Design = z.infer<typeof designSchema>;
export const DESIGN_DEFAULTS: Design = designSchema.parse({});

const KEY = "settings.fin_design";

export async function getDesign(tx: Tx): Promise<Design> {
  const [r] = await tx.select().from(s.setting).where(eq(s.setting.key, KEY));
  const p = designSchema.safeParse({ ...DESIGN_DEFAULTS, ...((r?.value ?? {}) as object) });
  return p.success ? p.data : DESIGN_DEFAULTS;
}

export async function saveDesign(tx: Tx, raw: unknown) {
  const v = designSchema.parse(raw);
  await tx.insert(s.setting).values({ key: KEY, value: v }).onConflictDoUpdate({ target: [s.setting.companyId, s.setting.key], set: { value: v, updatedAt: new Date() } });
  return v;
}

/** Reads a design override from a preview address (?layout=&accent=…), falling back to `base`. */
export function designFromQuery(base: Design, q: Record<string, string | undefined>): Design {
  const bool = (k: keyof Design) => (q[k] === undefined ? base[k] : q[k] === "1");
  const p = designSchema.safeParse({
    ...base,
    layout: q.layout ?? base.layout,
    accent: q.accent ? `#${q.accent.replace(/^#/, "")}` : base.accent,
    font: q.font ?? base.font,
    showLogo: bool("showLogo"),
    showStamp: bool("showStamp"),
    showSignatures: bool("showSignatures"),
    showLineNumbers: bool("showLineNumbers"),
    showBank: bool("showBank"),
    englishTitle: bool("englishTitle"),
    footer: q.footer ?? base.footer,
  });
  return p.success ? p.data : base;
}
