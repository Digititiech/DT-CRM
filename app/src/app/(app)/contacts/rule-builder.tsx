"use client";
import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { fieldValuesAction } from "./actions";

type Rule = { f: string; op: string; v?: string; v2?: string };
type RuleSet = { m: "all" | "any"; r: Rule[] };
type Opt = { id: string; name: string };
export type RuleSources = {
  people: Opt[];
  tags: Opt[];
  numbers: Opt[];
  types: { key: string; name: string; stages: Opt[] }[];
  forms: Opt[];
  campaigns: Opt[];
  fields: { key: string; label: string; type: string; options: { value: string; label: string }[] }[];
};

// The value each field takes, which decides its operators and inputs.
type Kind = "text" | "phone" | "date" | "number" | "select" | "multi" | "user" | "follower" | "tag" | "bool" | "card" | "cardUser" | "chatNumber" | "form" | "task" | "campaign";
const OPS: Record<Kind, string[]> = {
  text: ["contains", "not_contains", "is", "is_not", "empty", "set"],
  phone: ["contains", "starts", "is"],
  date: ["last", "older", "after", "before", "between", "empty"],
  number: ["eq", "gt", "lt", "nbetween", "empty", "set"],
  select: ["is", "is_not", "empty", "set"],
  multi: ["has", "not_has"],
  user: ["is", "is_not", "empty", "set"],
  follower: ["is", "not", "empty"],
  tag: ["has", "not", "none"],
  bool: ["yes", "no"],
  card: ["any", "open", "won", "lost", "abandoned", "none"],
  cardUser: ["is"],
  chatNumber: ["has", "not", "none"],
  form: ["any", "last", "never"],
  task: ["open", "late", "none"],
  campaign: ["got", "never"],
};
const NO_VALUE = new Set(["empty", "set", "none", "yes", "no"]);

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => {
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as RuleSet;
  } catch {
    return null;
  }
};

/**
 * "Advanced filter" for customers: rules on the customer, custom fields, cards,
 * conversations, forms, tasks and campaigns, all or any. Applied rules live in
 * the address (rules=), so a result can be saved as a smart list.
 */
export function RuleBuilder({ src }: { src: RuleSources }) {
  const t = useTranslations("contacts.rules");
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const applied = useMemo(() => unb64(sp.get("rules") ?? ""), [sp]);
  const [open, setOpen] = useState(false);
  const [set, setSet] = useState<RuleSet>(applied ?? { m: "all", r: [{ f: "name", op: "contains", v: "" }] });

  const fields = useMemo(() => {
    const list: { f: string; label: string; group: string; kind: Kind; options?: Opt[] }[] = [
      { f: "name", label: t("f_name"), group: "customer", kind: "text" },
      { f: "phone", label: t("f_phone"), group: "customer", kind: "phone" },
      { f: "email", label: t("f_email"), group: "customer", kind: "text" },
      { f: "owner", label: t("f_owner"), group: "customer", kind: "user" },
      { f: "follower", label: t("f_follower"), group: "customer", kind: "follower" },
      { f: "tag", label: t("f_tag"), group: "customer", kind: "tag" },
      { f: "source", label: t("f_source"), group: "customer", kind: "select" },
      { f: "created", label: t("f_created"), group: "customer", kind: "date" },
      { f: "activity", label: t("f_activity"), group: "customer", kind: "date" },
      { f: "dnd", label: t("f_dnd"), group: "customer", kind: "bool" },
      ...src.fields.map((x) => ({
        f: `field.${x.key}`,
        label: x.label,
        group: "fields",
        kind: (x.type === "number" || x.type === "money" ? "number" : x.type === "date" ? "date" : x.type === "select" ? "select" : x.type === "multiselect" ? "multi" : "text") as Kind,
        options: x.options.map((o) => ({ id: o.value, name: o.label })),
      })),
      { f: "card", label: t("f_card"), group: "cards", kind: "card" },
      { f: "card_assignee", label: t("f_cardAssignee"), group: "cards", kind: "cardUser" },
      { f: "card_created", label: t("f_cardCreated"), group: "cards", kind: "date" },
      { f: "chat_number", label: t("f_chatNumber"), group: "chats", kind: "chatNumber" },
      { f: "last_in", label: t("f_lastIn"), group: "chats", kind: "date" },
      { f: "last_out", label: t("f_lastOut"), group: "chats", kind: "date" },
      { f: "waiting", label: t("f_waiting"), group: "chats", kind: "bool" },
      { f: "unread", label: t("f_unread"), group: "chats", kind: "bool" },
      { f: "messages", label: t("f_messages"), group: "chats", kind: "number" },
      { f: "form", label: t("f_form"), group: "forms", kind: "form" },
      { f: "task", label: t("f_task"), group: "other", kind: "task" },
      { f: "campaign", label: t("f_campaign"), group: "other", kind: "campaign" },
    ];
    return list;
  }, [src, t]);
  const byF = new Map(fields.map((x) => [x.f, x]));
  // Values customers really have, fetched once per picked field: choice fields become a list, text fields get suggestions.
  const [values, setValues] = useState<Record<string, { value: string; n: number }[]>>({});
  const wanted = open ? [...new Set(set.r.map((r) => r.f).filter((f) => (f === "source" || f.startsWith("field.")) && byF.get(f)?.kind !== "number" && byF.get(f)?.kind !== "date"))] : [];
  const missing = wanted.filter((f) => !(f in values)).join("|");
  useEffect(() => {
    if (!missing) return;
    let live = true;
    for (const f of missing.split("|"))
      fieldValuesAction(f).then((v) => live && setValues((cur) => ({ ...cur, [f]: v }))).catch(() => live && setValues((cur) => ({ ...cur, [f]: [] })));
    return () => { live = false; };
  }, [missing]);
  const choices = (f: string, defined: Opt[] = []) => {
    const seen = values[f] ?? [];
    const count = new Map(seen.map((x) => [x.value, x.n]));
    const out: Opt[] = defined.map((o) => ({ id: o.id, name: count.has(o.id) ? `${o.name} (${count.get(o.id)!.toLocaleString("en")})` : o.name }));
    const known = new Set(defined.map((o) => o.id));
    for (const x of seen) if (!known.has(x.value)) out.push({ id: x.value, name: `${x.value} (${x.n.toLocaleString("en")})` });
    return out;
  };
  const groups = ["customer", "fields", "cards", "chats", "forms", "other"].filter((g) => fields.some((x) => x.group === g));

  const update = (i: number, patch: Partial<Rule>) => setSet((s) => ({ ...s, r: s.r.map((r, k) => (k === i ? { ...r, ...patch } : r)) }));
  const changeField = (i: number, f: string) => {
    const kind = byF.get(f)?.kind ?? "text";
    update(i, { f, op: OPS[kind][0], v: "", v2: "" });
  };
  const apply = (next: RuleSet | null) => {
    const p = new URLSearchParams(sp.toString());
    p.delete("page");
    const clean = next ? { ...next, r: next.r.filter((r) => r.f) } : null;
    if (clean && clean.r.length) p.set("rules", b64(JSON.stringify(clean)));
    else p.delete("rules");
    router.push(`${path}${p.size ? `?${p}` : ""}`, { scroll: false });
    setOpen(false);
  };

  const input = "h-9 rounded-[10px] border border-line bg-surface px-2 text-[13px] outline-none focus:border-brand";
  const optList = (opts: Opt[], value: string | undefined, onChange: (v: string) => void, anyLabel?: string) => (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={`${input} min-w-40`} aria-label={t("value")}>
      {anyLabel !== undefined ? <option value="">{anyLabel}</option> : <option value="" disabled>{t("choose")}</option>}
      {opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );

  const valueInputs = (r: Rule, i: number) => {
    const fd = byF.get(r.f);
    if (!fd || fd.kind === "task" || fd.kind === "bool" || (NO_VALUE.has(r.op) && fd.kind !== "card")) return null;
    const k = fd.kind;
    if (k === "date") {
      if (r.op === "last" || r.op === "older")
        return (
          <span className="flex items-center gap-1.5 text-[13px]">
            <input type="number" min={1} value={r.v ?? ""} onChange={(e) => update(i, { v: e.target.value })} className={`${input} w-20`} aria-label={t("days")} />
            {t("days")}
          </span>
        );
      return (
        <span className="flex items-center gap-1.5 text-[13px]">
          <input type="date" value={r.v ?? ""} onChange={(e) => update(i, { v: e.target.value })} className={input} aria-label={t("value")} />
          {r.op === "between" && (
            <>
              {t("and")}
              <input type="date" value={r.v2 ?? ""} onChange={(e) => update(i, { v2: e.target.value })} className={input} aria-label={t("value2")} />
            </>
          )}
        </span>
      );
    }
    if (k === "number")
      return (
        <span className="flex items-center gap-1.5 text-[13px]">
          <input type="number" value={r.v ?? ""} onChange={(e) => update(i, { v: e.target.value })} className={`${input} w-28`} aria-label={t("value")} />
          {r.op === "nbetween" && (
            <>
              {t("and")}
              <input type="number" value={r.v2 ?? ""} onChange={(e) => update(i, { v2: e.target.value })} className={`${input} w-28`} aria-label={t("value2")} />
            </>
          )}
        </span>
      );
    if (k === "select" || k === "multi") {
      const opts = choices(r.f, fd.options ?? []);
      if (!opts.length && !(r.f in values)) return <span className="text-xs text-muted">{t("loading")}</span>;
      if (!opts.length) return <span className="text-xs text-muted">{t("noValues")}</span>;
      return optList(opts, r.v, (v) => update(i, { v }));
    }
    if (k === "user" || k === "follower" || k === "cardUser") return optList(src.people, r.v, (v) => update(i, { v }));
    if (k === "tag") return optList(src.tags, r.v, (v) => update(i, { v }));
    if (k === "chatNumber") return optList(src.numbers, r.v, (v) => update(i, { v }), t("anyNumber"));
    if (k === "campaign") return optList(src.campaigns, r.v, (v) => update(i, { v }), t("anyCampaign"));
    if (k === "form")
      return (
        <span className="flex flex-wrap items-center gap-1.5 text-[13px]">
          {optList(src.forms, r.v, (v) => update(i, { v }), t("anyForm"))}
          {r.op === "last" && (
            <>
              <input type="number" min={1} value={r.v2 ?? ""} onChange={(e) => update(i, { v2: e.target.value })} className={`${input} w-20`} aria-label={t("days")} />
              {t("days")}
            </>
          )}
        </span>
      );
    if (k === "card") {
      const ty = src.types.find((x) => x.key === r.v);
      return (
        <span className="flex flex-wrap items-center gap-1.5 text-[13px]">
          <select value={r.v ?? ""} onChange={(e) => update(i, { v: e.target.value, v2: "" })} className={`${input} min-w-40`} aria-label={t("workflow")}>
            <option value="">{t("anyWorkflow")}</option>
            {src.types.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
          </select>
          {ty && r.op !== "none" && (
            <select value={r.v2 ?? ""} onChange={(e) => update(i, { v2: e.target.value })} className={`${input} min-w-36`} aria-label={t("stage")}>
              <option value="">{t("anyStage")}</option>
              {ty.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </span>
      );
    }
    const hints = r.f.startsWith("field.") ? values[r.f] ?? [] : [];
    return (
      <>
        <input value={r.v ?? ""} onChange={(e) => update(i, { v: e.target.value })} list={hints.length ? `vals-${i}` : undefined} placeholder={hints.length ? t("typeOrPick") : undefined} className={`${input} w-56`} aria-label={t("value")} dir={k === "phone" ? "ltr" : "auto"} />
        {hints.length > 0 && <datalist id={`vals-${i}`}>{hints.map((x) => <option key={x.value} value={x.value}>{`${x.n.toLocaleString("en")}`}</option>)}</datalist>}
      </>
    );
  };

  const count = applied?.r.length ?? 0;
  return (
    <div className="contents">
      <button
        type="button"
        onClick={() => { setSet(applied ?? { m: "all", r: [{ f: "name", op: "contains", v: "" }] }); setOpen((o) => !o); }}
        aria-expanded={open}
        className={`flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-semibold ${count ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface text-gray-700 hover:border-brand"}`}
      >
        <Icon name="filter" size={15} />
        {t("button")}
        {count > 0 && <span className="rounded-full bg-brand px-1.5 text-[11px] text-brand-ink">{count}</span>}
      </button>
      {open && (
        <section aria-label={t("title")} className="order-last w-full rounded-[14px] border border-brand/30 bg-surface p-4 shadow-[0_8px_24px_rgba(15,118,110,.08)]">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold">{t("title")}</span>
            <span className="text-muted">{t("show")}</span>
            <div role="radiogroup" aria-label={t("match")} className="flex rounded-[10px] border border-line p-0.5">
              {(["all", "any"] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={set.m === m} onClick={() => setSet((s) => ({ ...s, m }))} className={`rounded-lg px-3 py-1 text-[13px] ${set.m === m ? "bg-brand text-brand-ink" : "text-gray-600"}`}>
                  {t(`m_${m}`)}
                </button>
              ))}
            </div>
          </div>
          <ol className="space-y-2">
            {set.r.map((r, i) => {
              const fd = byF.get(r.f);
              return (
                <li key={i} className="flex flex-wrap items-center gap-2 rounded-xl bg-background p-2">
                  <span className="w-12 text-center text-xs font-semibold text-gray-500">{i === 0 ? t("where") : t(`join_${set.m}`)}</span>
                  <select value={r.f} onChange={(e) => changeField(i, e.target.value)} className={`${input} min-w-44`} aria-label={t("field")}>
                    {groups.map((g) => (
                      <optgroup key={g} label={t(`g_${g}`)}>
                        {fields.filter((x) => x.group === g).map((x) => <option key={x.f} value={x.f}>{x.label}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  <select value={r.op} onChange={(e) => update(i, { op: e.target.value })} className={`${input} min-w-36`} aria-label={t("operator")}>
                    {OPS[fd?.kind ?? "text"].map((o) => <option key={o} value={o}>{t(`op_${fd?.kind === "card" || fd?.kind === "task" || fd?.kind === "form" || fd?.kind === "campaign" ? `${fd.kind}_${o}` : o}`)}</option>)}
                  </select>
                  {valueInputs(r, i)}
                  <button type="button" onClick={() => setSet((s) => ({ ...s, r: s.r.filter((_, k) => k !== i) }))} aria-label={t("remove")} className="ms-auto flex h-8 w-8 items-center justify-center rounded-lg text-subtle hover:bg-red-50 hover:text-red-700">
                    <Icon name="close" size={15} />
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setSet((s) => ({ ...s, r: [...s.r, { f: "tag", op: "has", v: "" }] }))} className="flex h-9 items-center gap-1 rounded-[10px] border border-dashed border-line px-3 text-[13px] font-semibold text-brand hover:border-brand">
              <Icon name="plus" size={14} />
              {t("add")}
            </button>
            <span className="flex-1" />
            {count > 0 && <button type="button" onClick={() => apply(null)} className="text-[13px] text-muted underline">{t("clear")}</button>}
            <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-[10px] border border-line px-3 text-[13px]">{t("cancel")}</button>
            <button type="button" onClick={() => apply(set)} className="h-9 rounded-[10px] bg-brand px-4 text-[13px] font-semibold text-brand-ink">{t("apply")}</button>
          </div>
          <p className="mt-2 text-xs text-muted">{t("saveHint")}</p>
        </section>
      )}
    </div>
  );
}
