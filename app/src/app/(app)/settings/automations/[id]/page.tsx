import { notFound, redirect } from "next/navigation";
import { asc, ne } from "drizzle-orm";
import { getTranslations, getLocale } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { getRule } from "@/lib/automation/rules";
import { listTypes, userNames } from "@/lib/work/service";
import { RuleEditor, type EditorData } from "./rule-editor";

/** Rule editor page: /automations/new or /automations/<id>. Company admins. */
export default async function RulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireFeature("automations", "write");
  if (user.role !== "admin") redirect("/settings/automations");
  const actor = actorOf(user);
  const locale = await getLocale();
  const tv = await getTranslations("variables");
  const rule = id === "new" ? null : await getRule(actor, id);
  if (id !== "new" && !rule) notFound();
  const [types, people, lists] = await Promise.all([
    listTypes(actor),
    userNames(actor),
    withActor(actor, async (tx) => ({
      templates: await tx.select({ id: s.messageTemplate.id, name: s.messageTemplate.name }).from(s.messageTemplate).orderBy(asc(s.messageTemplate.name)),
      forms: await tx.select({ id: s.form.id, name: s.form.name, slug: s.form.slug, fields: s.form.fields }).from(s.form).orderBy(asc(s.form.name)),
      tags: await tx.select({ name: s.tag.name }).from(s.tag).orderBy(asc(s.tag.name)),
      numbers: await tx.select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label }).from(s.whatsappNumber).where(ne(s.whatsappNumber.status, "archive")).orderBy(asc(s.whatsappNumber.label)),
    })),
  ]);
  const L = (ar: string, en: string) => (locale === "en" ? en : ar);
  const data: EditorData = {
    types: types.map((t) => ({ key: t.key, name: L(t.nameAr, t.nameEn), stages: t.stages.map((st) => ({ key: st.key, name: L(st.nameAr, st.nameEn) })) })),
    people: people.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name })),
    templates: lists.templates,
    forms: lists.forms.map((f) => ({ id: f.id, name: f.name, fields: (f.fields as s.FormFieldDef[]).map((x) => ({ key: x.key, label: L(x.labelAr, x.labelEn) || x.key })) })),
    tags: lists.tags.map((t) => t.name),
    numbers: lists.numbers,
    formTokens: lists.forms.map((f) => ({ token: `{{form:${f.slug}}}`, label: tv("formLink", { name: f.name }) })),
  };
  return (
    <RuleEditor
      id={rule?.id ?? null}
      data={data}
      initial={{
        name: rule?.name ?? "",
        trigger: (rule?.trigger as never) ?? "form.submitted",
        triggerFilter: (rule?.triggerFilter as Record<string, string>) ?? {},
        match: (rule?.match as "all" | "any") ?? "all",
        conditions: (rule?.conditions as s.RuleCondition[]) ?? [],
        actions: (rule?.actions as s.RuleAction[]) ?? [],
        elseActions: (rule?.elseActions as s.RuleAction[]) ?? [],
        active: rule?.active ?? true,
      }}
    />
  );
}
