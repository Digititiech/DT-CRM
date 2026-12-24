import { asc, eq } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";

export async function listTemplates(actor: Actor) {
  return withActor(actor, (tx) => tx.select().from(s.messageTemplate).orderBy(asc(s.messageTemplate.category), asc(s.messageTemplate.name)));
}

/** `attachment`: undefined keeps the current file, null removes it. */
export async function saveTemplate(
  actor: Actor,
  id: string | null,
  v: { name: string; category?: string | null; bodyAr: string; bodyEn: string; attachment?: { path: string; mime: string; name: string } | null },
) {
  const name = v.name.trim();
  if (!name) throw new Error("name required");
  if (!v.bodyAr.trim() && !v.bodyEn.trim() && !v.attachment) throw new Error("write the message in Arabic or English");
  if (v.bodyAr.length > 4000 || v.bodyEn.length > 4000) throw new Error("message too long");
  return withActor(actor, async (tx) => {
    const row = {
      name,
      category: v.category?.trim() || null,
      bodyAr: v.bodyAr,
      bodyEn: v.bodyEn,
      updatedAt: new Date(),
      ...(v.attachment === undefined ? {} : { attachmentPath: v.attachment?.path ?? null, attachmentMime: v.attachment?.mime ?? null, attachmentName: v.attachment?.name ?? null }),
    };
    if (id) {
      const r = await tx.update(s.messageTemplate).set(row).where(eq(s.messageTemplate.id, id)).returning({ id: s.messageTemplate.id });
      if (!r.length) throw new Error("not allowed");
      return id;
    }
    const [r] = await tx
      .insert(s.messageTemplate)
      .values({ ...row, createdByUserId: actor.kind === "user" ? actor.userId : null })
      .returning({ id: s.messageTemplate.id });
    return r.id;
  });
}

export async function deleteTemplate(actor: Actor, id: string) {
  return withActor(actor, async (tx) => {
    const r = await tx.delete(s.messageTemplate).where(eq(s.messageTemplate.id, id)).returning({ id: s.messageTemplate.id });
    if (!r.length) throw new Error("not allowed");
  });
}
