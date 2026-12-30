import { QR_TYPES } from "@/lib/channels";
import { getDates } from "@/lib/dates-server";
import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq, isNull, ne, or, inArray } from "drizzle-orm";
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
      numbers: await tx.select({ id: s.whatsappNumber.id, label: s.whatsappNumber.label }).from(s.whatsappNumber).where(and(ne(s.whatsappNumber.status, "archive"), inArray(s.whatsappNumber.type, [...QR_TYPES]))).orderBy(asc(s.whatsappNumber.label)),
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
  // Run history: the latest events of this rule's trigger and what happened to this rule.
  const runs = rule
    ? await withActor(actor, async (tx) =>
        tx
          .select({ id: s.automationJob.id, createdAt: s.automationJob.createdAt, status: s.automationJob.status, log: s.automationJob.log, error: s.automationJob.error, ruleId: s.automationJob.ruleId, payload: s.automationJob.payload })
          .from(s.automationJob)
          .where(or(eq(s.automationJob.ruleId, rule.id), and(eq(s.automationJob.event, rule.trigger), isNull(s.automationJob.ruleId))))
          .orderBy(desc(s.automationJob.createdAt))
          .limit(15),
      )
    : [];
  const tr = await getTranslations("automations.runs");
  const dt = await getDates();
  const fmtAt = (d: Date) => dt.at(d);
  const mine = (lines: string[]) => (rule ? lines.filter((l) => l.includes(`"${rule.name}"`) || !l.startsWith("rule ")) : lines);
  return (
    <>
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
    {rule && (
      <section className="mx-auto mt-6 max-w-4xl rounded-[14px] border border-line bg-surface p-4 text-sm">
        <h2 className="font-semibold">{tr("title")}</h2>
        <p className="mb-3 text-xs text-muted">{tr("help")}</p>
        {runs.length === 0 ? (
          <p className="text-muted">{tr("none")}</p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {runs.map((j) => {
              const lines = mine((j.log as string[]) ?? []);
              const ran = j.ruleId === rule.id || lines.some((l) => l.startsWith(`rule "${rule.name}" →`));
              const skipped = lines.find((l) => l.startsWith(`rule "${rule.name}": skipped`));
              return (
                <li key={j.id} className="flex flex-col gap-1 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-subtle">{fmtAt(j.createdAt)}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${j.status === "failed" ? "bg-red-100 text-red-800" : j.status === "pending" ? "bg-amber-100 text-amber-900" : ran ? "bg-emerald-100 text-emerald-800" : "bg-line-soft text-gray-700"}`}>
                      {j.status === "failed" ? tr("failed") : j.status === "pending" ? tr("pending") : ran ? tr("ran") : skipped ? tr("skipped") : tr("notThis")}
                    </span>
                    {typeof (j.payload as Record<string, unknown>).contactId === "string" && (
                      <a href={`/contacts/${(j.payload as Record<string, string>).contactId}`} className="text-xs text-brand underline">{tr("customer")}</a>
                    )}
                  </div>
                  {(lines.length > 0 || j.error) && (
                    <code dir="ltr" className="block whitespace-pre-wrap rounded-[8px] bg-background px-2 py-1 text-start text-[11.5px] text-gray-700">{[...lines, ...(j.error ? [`error: ${j.error}`] : [])].join("\n")}</code>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    )}
    </>
  );
}
