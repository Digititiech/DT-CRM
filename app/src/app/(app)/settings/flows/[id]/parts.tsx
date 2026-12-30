"use client";
import { useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { ACTIONS, OPS, VARS, type ActionDef, type InputDef, type Ref, type VarDef } from "@/lib/flows/registry";
import type { DocLineInput, FlowCond, FlowOp } from "@/lib/flows/types";

type Named = { id: string; name: string };
type Field = { key: string; name: string; type: string };
export type BuilderData = {
  types: { key: string; name: string; stages: { key: string; name: string }[]; fields: Field[] }[];
  people: Named[];
  templates: Named[];
  forms: Named[];
  tags: string[];
  numbers: Named[];
  fields: Field[];
  lists: Named[];
  items: (Named & { price: string })[];
  accounts: (Named & { kind: string })[];
  /** Features the company's package lacks. */
  off: string[];
};
export type Have = { refs: Ref[]; outs: { id: string; type: keyof typeof ACTIONS; key: string }[] };

export const inp = "h-11 w-full min-w-0 rounded-[10px] border border-line bg-surface px-3 text-[15px] outline-none focus:border-brand";
export const useL = () => {
  const en = useLocale() === "en";
  return (x: { ar: string; en: string }) => (en ? x.en : x.ar);
};

export function Row({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {help && <span className="text-xs text-subtle">{help}</span>}
    </label>
  );
}

/** A plain dropdown; a stored value that no longer exists stays visible as empty. */
export function Pick({ value, onChange, options, label, empty }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string; empty?: string | null }) {
  const t = useTranslations("flows");
  return (
    <select aria-label={label} value={options.some((o) => o.value === value) ? value : ""} onChange={(e) => onChange(e.target.value)} className={inp}>
      {empty !== null && <option value="">{empty ?? t("choose")}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

/* ---------------------------------------------------------------- variables */
type Var = { key: string; label: string; kind: VarDef["kind"]; options?: { value: string; label: string }[] };
const kindOf = (type: string): VarDef["kind"] => (type === "number" || type === "amount" || type === "money" ? "number" : type === "date" ? "date" : "text");

export function useVars(data: BuilderData, have: Have, stepNo: (id: string) => number): { group: string; vars: Var[] }[] {
  const t = useTranslations("flows");
  const L = useL();
  const has = (r?: Ref) => !r || have.refs.includes(r);
  const people = data.people.map((p) => ({ value: p.id, label: p.name }));
  const stages = [...new Map(data.types.flatMap((x) => x.stages).map((x) => [x.key, x.name])).entries()].map(([value, label]) => ({ value, label }));
  const fixed = VARS.filter((v) => has(v.ref)).map((v) => ({
    key: v.key,
    label: L(v),
    kind: v.kind,
    options: v.kind === "person" ? people : v.kind === "stage" ? stages : v.kind === "type" ? data.types.map((x) => ({ value: x.key, label: x.name })) : v.kind === "status" ? ["open", "won", "lost", "abandoned"].map((x) => ({ value: x, label: t(`c_${x}` as "c_open") })) : v.kind === "bool" ? [{ value: "true", label: t("yes") }, { value: "false", label: t("no") }] : undefined,
  }));
  const cardFields = has("card") ? [...new Map(data.types.flatMap((x) => x.fields).map((f) => [f.key, f])).values()].filter((f) => f.type !== "file") : [];
  return [
    { group: t("variable"), vars: fixed },
    { group: t("fields"), vars: has("contact") ? data.fields.filter((f) => f.type !== "file").map((f) => ({ key: `contact.field.${f.key}`, label: f.name, kind: kindOf(f.type) })) : [] },
    { group: t("cardFields"), vars: cardFields.map((f) => ({ key: `card.field.${f.key}`, label: f.name, kind: kindOf(f.type) })) },
    { group: t("steps"), vars: have.outs.map((o) => { const a: ActionDef = ACTIONS[o.type]; const out = a.outputs!.find((x) => x.key === o.key)!; return { key: `steps.${o.id}.${o.key}`, label: t("resultOf", { n: stepNo(o.id), name: L(out) }), kind: (o.key === "total" || o.key === "amount" ? "number" : "text") as VarDef["kind"] }; }) },
  ].filter((g) => g.vars.length);
}

/** Text with a dropdown that puts a variable where the cursor is. */
export function VarInput({ value, onChange, vars, label, multiline }: { value: string; onChange: (v: string) => void; vars: ReturnType<typeof useVars>; label: string; multiline?: boolean }) {
  const t = useTranslations("flows");
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const insert = (key: string) => {
    if (!key) return;
    const token = `{{${key}}}`;
    const el = ref.current;
    const at = el?.selectionStart ?? value.length;
    onChange(value.slice(0, at) + token + value.slice(el?.selectionEnd ?? at));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };
  const list = vars.map((g) => ({ ...g, vars: g.vars.filter((v) => !["person", "bool"].includes(v.kind)) })).filter((g) => g.vars.length);
  return (
    <span className="flex min-w-0 flex-col gap-1.5">
      {multiline ? (
        <textarea ref={ref} aria-label={label} rows={3} value={value} onChange={(e) => onChange(e.target.value)} className={`${inp} h-auto py-2`} />
      ) : (
        <input ref={ref} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={inp} />
      )}
      <select aria-label={`${label}: ${t("insertVar")}`} value="" onChange={(e) => insert(e.target.value)} className="h-9 self-start rounded-lg border border-line bg-background px-2 text-[13px] text-muted">
        <option value="">{t("insertVar")}</option>
        {list.map((g) => <optgroup key={g.group} label={g.group}>{g.vars.map((v) => <option key={v.key} value={v.key}>{v.label}</option>)}</optgroup>)}
      </select>
    </span>
  );
}

/* ---------------------------------------------------------------- conditions */
export function Conditions({ match, conditions, onChange, vars, tags, hasContact }: { match: "all" | "any"; conditions: FlowCond[]; onChange: (p: { match?: "all" | "any"; conditions?: FlowCond[] }) => void; vars: ReturnType<typeof useVars>; tags: string[]; hasContact: boolean }) {
  const t = useTranslations("flows");
  const L = useL();
  const flat = vars.flatMap((g) => g.vars);
  const set = (i: number, c: FlowCond) => onChange({ conditions: conditions.map((x, j) => (j === i ? c : x)) });
  return (
    <div className="flex flex-col gap-2">
      {conditions.length > 1 && <Pick label={t("only")} empty={null} value={match} onChange={(v) => onChange({ match: v as "all" | "any" })} options={[{ value: "all", label: t("all") }, { value: "any", label: t("anyOf") }]} />}
      {conditions.map((c, i) => {
        const isTag = c.op === "has_tag" || c.op === "no_tag";
        const v = flat.find((x) => x.key === c.field);
        const kind = v?.kind ?? "text";
        const ops = OPS.filter((o) => o.kinds.includes(kind));
        const noValue = OPS.find((o) => o.op === c.op)?.value === false;
        return (
          <div key={i} className="flex gap-2 rounded-xl bg-background p-2.5">
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-3">
              <select
                aria-label={t("variable")}
                value={isTag ? "tag" : c.field}
                onChange={(e) => {
                  if (e.target.value === "tag") return set(i, { field: "", op: "has_tag", value: "" });
                  const k = flat.find((x) => x.key === e.target.value)?.kind ?? "text";
                  const keep = OPS.some((o) => o.op === c.op && o.kinds.includes(k));
                  set(i, { field: e.target.value, op: keep ? c.op : "eq", value: "" });
                }}
                className={inp}
              >
                <option value="">{t("choose")}</option>
                {hasContact && <option value="tag">{t("tagVar")}</option>}
                {vars.map((g) => <optgroup key={g.group} label={g.group}>{g.vars.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</optgroup>)}
              </select>
              <Pick label={t("operator")} empty={null} value={c.op} onChange={(op) => set(i, { ...c, op: op as FlowOp })} options={isTag ? [{ value: "has_tag", label: t("has_tag") }, { value: "no_tag", label: t("no_tag") }] : ops.map((o) => ({ value: o.op, label: L(o) }))} />
              {!noValue &&
                (isTag ? (
                  <TagInput value={c.value ?? ""} tags={tags} onChange={(value) => set(i, { ...c, value })} label={t("value")} />
                ) : v?.options ? (
                  <Pick label={t("value")} value={c.value ?? ""} onChange={(value) => set(i, { ...c, value })} options={v.options} />
                ) : (
                  <input aria-label={t("value")} placeholder={t("value")} type={kind === "date" && (c.op === "before" || c.op === "after" || c.op === "eq") ? "date" : "text"} inputMode={kind === "number" || c.op.endsWith("_days") ? "decimal" : undefined} value={c.value ?? ""} onChange={(e) => set(i, { ...c, value: e.target.value })} className={inp} />
                ))}
            </div>
            <button type="button" aria-label={t("remove")} onClick={() => onChange({ conditions: conditions.filter((_, j) => j !== i) })} className="h-11 w-9 shrink-0 text-subtle hover:text-danger"><Icon name="close" size={16} /></button>
          </div>
        );
      })}
      <button type="button" onClick={() => onChange({ conditions: [...conditions, { field: "", op: "eq", value: "" }] })} className="flex h-10 items-center gap-1.5 self-start text-sm font-semibold text-brand"><Icon name="plus" size={16} />{t("addCondition")}</button>
    </div>
  );
}

export function TagInput({ value, onChange, tags, label }: { value: string; onChange: (v: string) => void; tags: string[]; label: string }) {
  return (
    <>
      <input list="flow-tags" aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className={inp} />
      <datalist id="flow-tags">{tags.map((x) => <option key={x} value={x} />)}</datalist>
    </>
  );
}

/* ---------------------------------------------------------------- one input of a step, by its kind in the registry */
export function StepInput({ def, value, onChange, data, vars }: { def: InputDef; value: unknown; onChange: (v: unknown) => void; data: BuilderData; vars: ReturnType<typeof useVars> }) {
  const t = useTranslations("flows");
  const L = useL();
  const label = L(def);
  const text = typeof value === "string" || typeof value === "number" ? String(value) : "";
  const named = (xs: Named[]) => xs.map((x) => ({ value: x.id, label: x.name }));
  const roles = [{ value: "owner", label: t("owner") }, { value: "item_assignee", label: t("itemAssignee") }];
  switch (def.kind) {
    case "text": return <VarInput multiline label={label} value={text} onChange={onChange} vars={vars} />;
    case "line": return <VarInput label={label} value={text} onChange={onChange} vars={vars} />;
    case "number":
    case "minutes": return <input aria-label={label} inputMode="decimal" value={text} onChange={(e) => onChange(e.target.value)} className={inp} />;
    case "choice": return <Pick label={label} empty={null} value={text} onChange={onChange} options={(def.options ?? []).map((o) => ({ value: o.value, label: L(o) }))} />;
    case "template": return <Pick label={label} value={text} onChange={onChange} options={named(data.templates)} />;
    case "sender": return <Pick label={label} empty={null} value={text || "chat"} onChange={onChange} options={[{ value: "chat", label: t("fromChat") }, { value: "owner", label: t("fromOwner") }, ...named(data.numbers)]} />;
    case "type": return <Pick label={label} value={text} onChange={onChange} options={data.types.map((x) => ({ value: x.key, label: x.name }))} />;
    case "stage":
      return (
        <select aria-label={label} value={text} onChange={(e) => onChange(e.target.value)} className={inp}>
          <option value="">{t("choose")}</option>
          {data.types.map((x) => <optgroup key={x.key} label={x.name}>{x.stages.map((st) => <option key={st.key} value={st.key}>{st.name}</option>)}</optgroup>)}
        </select>
      );
    case "tag": return <TagInput value={text} onChange={onChange} tags={data.tags} label={label} />;
    case "person": return <Pick label={label} value={text} onChange={onChange} options={[...(def.key === "userId" ? [{ value: "default", label: t("default") }] : roles), ...named(data.people)]} />;
    case "expense_account": return <Pick label={label} value={text} onChange={onChange} options={named(data.accounts.filter((a) => a.kind === "expense"))} />;
    case "money_account": return <Pick label={label} value={text} onChange={onChange} options={named(data.accounts.filter((a) => a.kind === "cash" || a.kind === "bank"))} />;
    case "people": {
      const chosen = Array.isArray(value) ? (value as string[]) : [];
      return (
        <span className="flex max-h-52 flex-col overflow-y-auto rounded-[10px] border border-line">
          {[...roles, { value: "managers", label: t("managers") }, ...named(data.people)].map((p) => (
            <label key={p.value} className="flex min-h-10 items-center gap-2.5 px-3 text-[15px]">
              <input type="checkbox" className="h-4 w-4" checked={chosen.includes(p.value)} onChange={(e) => onChange(e.target.checked ? [...chosen, p.value] : chosen.filter((x) => x !== p.value))} />
              {p.label}
            </label>
          ))}
        </span>
      );
    }
    case "lines": return <Lines value={Array.isArray(value) ? (value as DocLineInput[]) : []} onChange={onChange} data={data} vars={vars} />;
  }
}

function Lines({ value, onChange, data, vars }: { value: DocLineInput[]; onChange: (v: DocLineInput[]) => void; data: BuilderData; vars: ReturnType<typeof useVars> }) {
  const t = useTranslations("flows");
  const set = (i: number, p: DocLineInput) => onChange(value.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <span className="flex flex-col gap-2">
      {value.map((l, i) => {
        const item = data.items.find((x) => x.id === l.itemId);
        return (
          <span key={i} className="flex flex-col gap-2 rounded-xl bg-background p-2.5">
            <span className="flex gap-2">
              <Pick label={t("item")} empty={t("customItem")} value={l.itemId ?? ""} onChange={(itemId) => set(i, { itemId })} options={data.items.map((x) => ({ value: x.id, label: x.name }))} />
              {value.length > 1 && <button type="button" aria-label={t("remove")} onClick={() => onChange(value.filter((_, j) => j !== i))} className="w-9 shrink-0 text-subtle hover:text-danger"><Icon name="close" size={16} /></button>}
            </span>
            {!item && <Row label={t("description")}><VarInput label={t("description")} value={l.description ?? ""} onChange={(description) => set(i, { description })} vars={vars} /></Row>}
            <span className="grid grid-cols-2 gap-2">
              <Row label={t("qty")}><input aria-label={t("qty")} inputMode="decimal" value={l.qty ?? ""} placeholder="1" onChange={(e) => set(i, { qty: e.target.value })} className={inp} /></Row>
              <Row label={t("price")} help={item && !l.price ? t("priceFromItem", { price: Number(item.price) }) : undefined}><input aria-label={t("price")} inputMode="decimal" value={l.price ?? ""} onChange={(e) => set(i, { price: e.target.value })} className={inp} /></Row>
            </span>
          </span>
        );
      })}
      <button type="button" onClick={() => onChange([...value, { itemId: "", description: "", qty: "1", price: "" }])} className="flex h-10 items-center gap-1.5 self-start text-sm font-semibold text-brand"><Icon name="plus" size={16} />{t("addLine")}</button>
    </span>
  );
}
