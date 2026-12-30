import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import * as s from "@/db/schema";
import { getCompanySettings } from "@/lib/settings/company";
import type { FieldDef, StageDef } from "./defaults";
import { buildTitle, type TitleInput } from "./title";

/** After a card is created: fill its title from the template when it has none. */
export async function applyTitleTemplate(tx: Tx, itemId: string, opts: { force?: boolean; template?: string | null; answers?: Record<string, unknown>; answerFields?: TitleInput["answerFields"] } = {}) {
  const [row] = await tx
    .select({ item: s.workItem, type: s.workItemType, contact: s.contact })
    .from(s.workItem)
    .innerJoin(s.workItemType, eq(s.workItemType.id, s.workItem.typeId))
    .innerJoin(s.contact, eq(s.contact.id, s.workItem.contactId))
    .where(eq(s.workItem.id, itemId));
  if (!row) return null;
  const template = opts.template?.trim() || (row.type.rules as { titleTemplate?: string }).titleTemplate;
  if (!template || (row.item.title && !opts.force)) return null;
  const stage = (row.type.stages as StageDef[]).find((x) => x.key === row.item.stage);
  const region = (await getCompanySettings(tx)).region;
  const title = buildTitle({
    template,
    timeZone: region.timeZone,
    dateFormat: region.dateFormat,
    contact: { phone: row.contact.phone, name: row.contact.name, email: row.contact.email, custom: (row.contact.custom ?? {}) as Record<string, unknown> },
    data: (row.item.data ?? {}) as Record<string, unknown>,
    fields: row.type.fields as FieldDef[],
    ref: row.item.ref,
    typeName: row.type.nameAr,
    stageName: stage?.nameAr ?? row.item.stage,
    createdAt: row.item.createdAt,
    answers: opts.answers,
    answerFields: opts.answerFields,
  });
  if (!title) return null;
  await tx.update(s.workItem).set({ title }).where(eq(s.workItem.id, itemId));
  return title;
}
