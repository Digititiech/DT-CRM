"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { VariableText } from "@/components/variable-text";
import type { RuleAction, RuleCondition } from "@/db/schema";
import type { RuleInput } from "@/lib/automation/rules";
import { TRIGGERS, type Trigger } from "@/lib/automation/triggers";
import { Icon } from "@/components/icons";
import { saveRuleAction } from "../actions";
import { deleteRuleConfirmed } from "../../../delete-actions";
import { ConfirmDelete } from "@/components/confirm-delete";

export type EditorData = {
  types: { key: string; name: string; stages: { key: string; name: string }[] }[];
  people: { id: string; name: string }[];
  templates: { id: string; name: string }[];
  forms: { id: string; name: string; fields: { key: string; label: string }[] }[];
  tags: string[];
  numbers: { id: string; label: string }[];
  formTokens: { token: string; label: string }[];
};

const k = (x: string) => x.replace(/\./g, "_");
const sel = "h-10 rounded-[10px] border border-line bg-surface px-2 text-sm";
const inp = "h-10 rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";
const STATUSES = ["open", "won", "lost", "abandoned"];
const OPS: RuleCondition["op"][] = ["eq", "neq", "contains", "gte", "lte", "set", "unset"];
const ACTIONS: RuleAction["type"][] = ["send_template", "send_text", "add_tag", "remove_tag", "create_task", "notify", "assign_owner", "create_item", "move_stage", "add_note", "wait"];

function blank(type: RuleAction["type"]): RuleAction {
  switch (type) {
    case "send_template": return { type, templateId: "" };
    case "send_text": return { type, text: "" };
    case "add_tag":
    case "remove_tag": return { type, tag: "" };
    case "create_task": return { type, title: "", assignee: "owner", dueHours: 24 };
    case "notify": return { type, users: ["owner"], text: "" };
    case "assign_owner": return { type, userId: "default" };
    case "create_item": return { type, typeKey: "" };
    case "move_stage": return { type, stage: "" };
    case "add_note": return { type, text: "" };
    case "wait": return { type, minutes: 60 };
  }
}

export function RuleEditor({ id, data, initial }: { id: string | null; data: EditorData; initial: RuleInput }) {
  const t = useTranslations("automation");
  const router = useRouter();
  const [rule, setRule] = useState<RuleInput>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (p: Partial<RuleInput>) => setRule((r) => ({ ...r, ...p }));
  const filter = rule.triggerFilter ?? {};
  const setFilter = (key: string, v: string) => set({ triggerFilter: { ...filter, [key]: v } });
  const typeOfFilter = data.types.find((x) => x.key === filter.typeKey);
  const allStages = typeOfFilter ? typeOfFilter.stages : [...new Map(data.types.flatMap((x) => x.stages).map((st) => [st.key, st])).values()];
  const form = data.forms.find((f) => f.id === filter.formId);
  const fieldOptions: { value: string; label: string }[] = [
    { value: "tag", label: t("fields.tag") },
    { value: "contact.owner", label: t("fields.contact_owner") },
    { value: "contact.dnd", label: t("fields.contact_dnd") },
    { value: "contact.source", label: t("fields.contact_source") },
    { value: "item.type", label: t("fields.item_type") },
    { value: "item.stage", label: t("fields.item_stage") },
    { value: "item.status", label: t("fields.item_status") },
    { value: "item.assignee", label: t("fields.item_assignee") },
    { value: "message.text", label: t("fields.message_text") },
    { value: "message.first", label: t("fields.message_first") },
    ...(form ? form.fields.map((f) => ({ value: `form.${f.key}`, label: `${t("fields.form")}: ${f.label}` })) : []),
  ];

  function save() {
    setErr(null);
    start(async () => {
      const r = await saveRuleAction(id, rule);
      if (r.ok) router.push("/settings/automations");
      else setErr(r.error);
    });
  }

  const actionEditor = (list: RuleAction[], onChange: (l: RuleAction[]) => void) => (
    <div className="flex flex-col gap-2">
      {list.map((a, i) => {
        const up = (p: Partial<RuleAction>) => onChange(list.map((x, j) => (j === i ? ({ ...x, ...p } as RuleAction) : x)));
        return (
          <div key={i} className="flex flex-wrap items-start gap-2 rounded-xl border border-line bg-surface p-3">
            <span className="mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-bold text-brand">{i + 1}</span>
            <select aria-label={t("editor.addAction")} value={a.type} onChange={(e) => onChange(list.map((x, j) => (j === i ? blank(e.target.value as RuleAction["type"]) : x)))} className={sel}>
              {ACTIONS.map((x) => (
                <option key={x} value={x}>{t(`actions.${x}`)}</option>
              ))}
            </select>
            <div className="flex min-w-[240px] flex-1 flex-wrap gap-2">
              {a.type === "send_template" && (
                <select aria-label={t("editor.template")} value={a.templateId} onChange={(e) => up({ templateId: e.target.value })} className={`${sel} flex-1`}>
                  <option value="">{t("editor.template")}…</option>
                  {data.templates.map((x) => (
                    <option key={x.id} value={x.id}>{x.name}</option>
                  ))}
                </select>
              )}
              {(a.type === "send_text" || a.type === "add_note") && (
                <VariableText label={t("editor.text")} value={a.text} onChange={(v) => up({ text: v })} rows={2} extra={data.formTokens} className="flex-1" />
              )}
              {(a.type === "send_text" || a.type === "send_template") && (
                <label className="flex w-full items-center gap-2 text-xs text-gray-600">
                  {t("editor.from")}
                  <select value={a.from || "chat"} onChange={(e) => up({ from: e.target.value })} className={`${sel} flex-1`}>
                    <option value="chat">{t("editor.fromChat")}</option>
                    <option value="owner">{t("editor.fromOwner")}</option>
                    {data.numbers.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
                  </select>
                </label>
              )}
              {(a.type === "add_tag" || a.type === "remove_tag") && (
                <>
                  <input aria-label={t("editor.tag")} list="tags" value={a.tag} onChange={(e) => up({ tag: e.target.value })} className={`${inp} flex-1`} />
                  <datalist id="tags">{data.tags.map((x) => <option key={x} value={x} />)}</datalist>
                </>
              )}
              {a.type === "create_task" && (
                <>
                  <input aria-label={t("editor.title")} placeholder={t("editor.title")} value={a.title} onChange={(e) => up({ title: e.target.value })} className={`${inp} flex-1`} />
                  <select aria-label={t("editor.assignee")} value={a.assignee} onChange={(e) => up({ assignee: e.target.value })} className={sel}>
                    <option value="owner">{t("editor.owner")}</option>
                    <option value="item_assignee">{t("editor.itemAssignee")}</option>
                    {data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <label className="flex items-center gap-1 text-xs text-gray-600">
                    {t("editor.hours")}
                    <input type="number" min={0} value={a.dueHours ?? ""} onChange={(e) => up({ dueHours: e.target.value ? Number(e.target.value) : undefined })} className={`${inp} w-20`} />
                  </label>
                </>
              )}
              {a.type === "notify" && (
                <>
                  <fieldset className="flex w-full flex-wrap gap-3 text-sm">
                    <legend className="sr-only">{t("editor.users")}</legend>
                    {[{ id: "owner", name: t("editor.owner") }, { id: "item_assignee", name: t("editor.itemAssignee") }, { id: "managers", name: t("editor.managers") }, { id: "rating_alert", name: t("editor.ratingAlert") }, { id: "intake_alert", name: t("editor.intakeAlert") }, ...data.people].map((p) => (
                      <label key={p.id} className="flex items-center gap-1.5">
                        <input type="checkbox" checked={a.users.includes(p.id)} onChange={(e) => up({ users: e.target.checked ? [...a.users, p.id] : a.users.filter((x) => x !== p.id) })} />
                        {p.name}
                      </label>
                    ))}
                  </fieldset>
                  <VariableText label={t("editor.text")} value={a.text} onChange={(v) => up({ text: v })} rows={2} extra={data.formTokens} className="w-full" />
                </>
              )}
              {a.type === "assign_owner" && (
                <select aria-label={t("editor.assignee")} value={a.userId} onChange={(e) => up({ userId: e.target.value })} className={`${sel} flex-1`}>
                  <option value="default">{t("editor.defaultUser")}</option>
                  {data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
              {a.type === "create_item" && (
                <>
                  <select aria-label={t("editor.type")} value={a.typeKey} onChange={(e) => up({ typeKey: e.target.value })} className={sel}>
                    <option value="">{t("editor.type")}…</option>
                    {data.types.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
                  </select>
                  <input aria-label={t("editor.title")} placeholder={t("editor.title")} value={a.title ?? ""} onChange={(e) => up({ title: e.target.value })} className={`${inp} flex-1`} />
                </>
              )}
              {a.type === "move_stage" && (
                <select aria-label={t("editor.stage")} value={a.stage} onChange={(e) => up({ stage: e.target.value })} className={`${sel} flex-1`}>
                  <option value="">{t("editor.stage")}…</option>
                  {allStages.map((st) => <option key={st.key} value={st.key}>{st.name}</option>)}
                </select>
              )}
              {a.type === "wait" && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="number" min={1} value={a.minutes} onChange={(e) => up({ minutes: Number(e.target.value) || 1 })} className={`${inp} w-24`} />
                  {t("editor.minutes")}
                </label>
              )}
            </div>
            <button type="button" onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label={t("editor.remove")} className="mt-1 rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600">
              <Icon name="close" size={14} />
            </button>
          </div>
        );
      })}
      <button type="button" onClick={() => onChange([...list, blank("send_template")])} className="self-start rounded-lg border border-dashed border-brand/50 px-3 py-1.5 text-sm text-brand hover:bg-teal-50">{t("editor.addAction")}</button>
    </div>
  );

  const block = (label: string, tone: string, body: React.ReactNode, help?: string) => (
    <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-[#F9FAFB] p-4">
      <div className="flex items-center gap-2">
        <span className={`rounded-lg px-3 py-1 text-sm font-bold ${tone}`}>{label}</span>
        {help && <span className="text-xs text-gray-500">{help}</span>}
      </div>
      {body}
    </section>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4 px-4 py-6 md:px-8">
      <nav className="flex items-center gap-2 text-[13px] text-gray-600">
        <Link href="/settings/automations">{t("title")}</Link>
        <span aria-hidden>›</span>
        <span>{rule.name || t("new")}</span>
      </nav>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex-1">
          <span className="sr-only">{t("editor.name")}</span>
          <input value={rule.name} onChange={(e) => set({ name: e.target.value })} placeholder={t("editor.name")} className="h-12 w-full rounded-xl border border-line bg-surface px-4 text-lg font-bold outline-none focus:border-brand" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={rule.active ?? true} onChange={(e) => set({ active: e.target.checked })} />
          {t("editor.active")}
        </label>
        {id && <ConfirmDelete action={deleteRuleConfirmed.bind(null, id)} title={t("deleteTitle", { name: rule.name || "" })} redirectTo="/settings/automations" />}
        <button type="button" disabled={pending} onClick={save} className="h-10 rounded-[10px] bg-brand px-5 font-semibold text-brand-ink disabled:opacity-50">{t("editor.save")}</button>
      </div>
      {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}

      {block(
        t("editor.when"),
        "bg-blue-100 text-blue-800",
        <div className="flex flex-wrap gap-2">
          <select aria-label={t("editor.when")} value={rule.trigger} onChange={(e) => set({ trigger: e.target.value as Trigger, triggerFilter: {} })} className={sel}>
            {TRIGGERS.map((x) => <option key={x} value={x}>{t(`triggers.${k(x)}` as "triggers.form_submitted")}</option>)}
          </select>
          {rule.trigger === "form.submitted" && (
            <select aria-label={t("editor.form")} value={filter.formId ?? ""} onChange={(e) => setFilter("formId", e.target.value)} className={sel}>
              <option value="">{t("editor.anyForm")}</option>
              {data.forms.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          )}
          {rule.trigger.startsWith("item.") && (
            <select aria-label={t("editor.type")} value={filter.typeKey ?? ""} onChange={(e) => setFilter("typeKey", e.target.value)} className={sel}>
              <option value="">{t("editor.anyType")}</option>
              {data.types.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
            </select>
          )}
          {rule.trigger === "item.stage_changed" && (
            <select aria-label={t("editor.toStage")} value={filter.to ?? ""} onChange={(e) => setFilter("to", e.target.value)} className={sel}>
              <option value="">{t("editor.anyStage")}</option>
              {allStages.map((st) => <option key={st.key} value={st.key}>{t("editor.toStage")}: {st.name}</option>)}
            </select>
          )}
          {rule.trigger === "item.assigned" && (
            <select aria-label={t("editor.toPerson")} value={filter.to ?? ""} onChange={(e) => setFilter("to", e.target.value)} className={sel}>
              <option value="">{t("editor.anyPerson")}</option>
              {data.people.map((p) => <option key={p.id} value={p.id}>{t("editor.toPerson")}: {p.name}</option>)}
            </select>
          )}
          {rule.trigger === "item.status_changed" && (
            <select aria-label={t("editor.toStatus")} value={filter.to ?? ""} onChange={(e) => setFilter("to", e.target.value)} className={sel}>
              <option value="">{t("editor.anyStatus")}</option>
              {STATUSES.map((st) => <option key={st} value={st}>{t("editor.toStatus")}: {st}</option>)}
            </select>
          )}
          {rule.trigger === "message.received" && (
            <select aria-label={t("editor.number")} value={filter.numberId ?? ""} onChange={(e) => setFilter("numberId", e.target.value)} className={sel}>
              <option value="">{t("editor.anyNumber")}</option>
              {data.numbers.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
            </select>
          )}
        </div>,
      )}

      {block(
        t("editor.if"),
        "bg-violet-100 text-violet-800",
        <div className="flex flex-col gap-2">
          <select aria-label={t("editor.if")} value={rule.match} onChange={(e) => set({ match: e.target.value as "all" | "any" })} className={`${sel} self-start`}>
            <option value="all">{t("editor.match.all")}</option>
            <option value="any">{t("editor.match.any")}</option>
          </select>
          {(rule.conditions ?? []).length === 0 && <p className="text-sm text-gray-500">{t("editor.noConditions")}</p>}
          {(rule.conditions ?? []).map((c, i) => {
            const isTag = c.op === "has_tag" || c.op === "no_tag";
            const up = (p: Partial<RuleCondition>) => set({ conditions: (rule.conditions ?? []).map((x, j) => (j === i ? { ...x, ...p } : x)) });
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface p-2.5">
                <select aria-label={t("fields.tag")} value={isTag ? "tag" : c.field} onChange={(e) => (e.target.value === "tag" ? up({ field: "", op: "has_tag" }) : up({ field: e.target.value, op: isTag ? "eq" : c.op }))} className={sel}>
                  {fieldOptions.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select>
                <select aria-label={t("ops.eq")} value={c.op} onChange={(e) => up({ op: e.target.value as RuleCondition["op"] })} className={sel}>
                  {(isTag ? (["has_tag", "no_tag"] as const) : OPS).map((o) => <option key={o} value={o}>{t(`ops.${o}`)}</option>)}
                </select>
                {c.op !== "set" && c.op !== "unset" && (
                  c.field === "item.type" ? (
                    <select aria-label={t("editor.value")} value={c.value ?? ""} onChange={(e) => up({ value: e.target.value })} className={sel}>
                      {data.types.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
                    </select>
                  ) : c.field === "item.stage" ? (
                    <select aria-label={t("editor.value")} value={c.value ?? ""} onChange={(e) => up({ value: e.target.value })} className={sel}>
                      {allStages.map((st) => <option key={st.key} value={st.key}>{st.name}</option>)}
                    </select>
                  ) : c.field === "contact.owner" || c.field === "item.assignee" ? (
                    <select aria-label={t("editor.value")} value={c.value ?? ""} onChange={(e) => up({ value: e.target.value })} className={sel}>
                      {data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  ) : (
                    <>
                      <input aria-label={t("editor.value")} list={isTag ? "tags-c" : undefined} value={c.value ?? ""} onChange={(e) => up({ value: e.target.value })} className={`${inp} flex-1`} />
                      {isTag && <datalist id="tags-c">{data.tags.map((x) => <option key={x} value={x} />)}</datalist>}
                    </>
                  )
                )}
                <button type="button" onClick={() => set({ conditions: (rule.conditions ?? []).filter((_, j) => j !== i) })} aria-label={t("editor.remove")} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600">
                  <Icon name="close" size={14} />
                </button>
              </div>
            );
          })}
          <button type="button" onClick={() => set({ conditions: [...(rule.conditions ?? []), { field: "contact.owner", op: "set" }] })} className="self-start rounded-lg border border-dashed border-violet-300 px-3 py-1.5 text-sm text-violet-700 hover:bg-violet-50">{t("editor.addCondition")}</button>
        </div>,
      )}

      {block(t("editor.then"), "bg-green-100 text-green-800", actionEditor(rule.actions, (l) => set({ actions: l })))}
      {block(t("editor.else"), "bg-gray-200 text-gray-700", actionEditor(rule.elseActions ?? [], (l) => set({ elseActions: l })), t("editor.elseHelp"))}
      <p className="text-xs text-gray-500">
        {t("editor.variables")}{" "}
        <span dir="ltr">{["contact.name", "contact.first_name", "user.name", "request.ref", "company.name", "form:…"].map((v) => `{{${v}}}`).join(" ")}</span>
      </p>
    </div>
  );
}
