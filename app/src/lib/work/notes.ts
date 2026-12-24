import { desc, eq } from "drizzle-orm";
import { withActor, type Actor } from "@/db/client";
import * as s from "@/db/schema";

/** Finds "@Name" mentions of active colleagues in a note (longest names first, so "@Sara Ali" beats "@Sara"). */
export function findMentions(body: string, team: { id: string; name: string }[]) {
  const ids: string[] = [];
  let rest = body;
  for (const p of [...team].sort((a, b) => b.name.length - a.name.length)) {
    const tag = `@${p.name}`;
    if (rest.includes(tag)) {
      ids.push(p.id);
      rest = rest.split(tag).join(" ");
    }
  }
  return ids;
}

export async function addNote(actor: Actor, workItemId: string, body: string) {
  if (actor.kind !== "user") throw new Error("notes are written by people");
  const text = body.trim();
  if (!text) throw new Error("empty note");
  if (text.length > 4000) throw new Error("note too long");
  return withActor(actor, async (tx) => {
    const [w] = await tx.select({ id: s.workItem.id, ref: s.workItem.ref }).from(s.workItem).where(eq(s.workItem.id, workItemId));
    if (!w) throw new Error("not found");
    const team = await tx.select({ id: s.user.id, name: s.user.name }).from(s.user).where(eq(s.user.active, true));
    const mentions = findMentions(text, team).filter((id) => id !== actor.userId);
    await tx.insert(s.workItemNote).values({ workItemId, userId: actor.userId, body: text, mentions });
    await tx.update(s.workItem).set({ lastActivityAt: new Date() }).where(eq(s.workItem.id, workItemId));
    if (mentions.length)
      await tx.insert(s.notification).values(mentions.map((userId) => ({ userId, kind: "mention", title: `#${w.ref}`, body: text.slice(0, 140), link: `/work/item/${workItemId}` })));
    return mentions;
  });
}

export async function listNotes(actor: Actor, workItemId: string) {
  return withActor(actor, (tx) =>
    tx.select().from(s.workItemNote).where(eq(s.workItemNote.workItemId, workItemId)).orderBy(desc(s.workItemNote.createdAt)).limit(200),
  );
}

