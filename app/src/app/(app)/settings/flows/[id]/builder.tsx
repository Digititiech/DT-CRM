"use client";
import { DateInput } from "@/components/date-input";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Icon, type IconName } from "@/components/icons";
import { ISSUE_TEXT, haveBefore, issuesOf, triggerRefs } from "@/lib/flows/define";
import { ACTIONS, DATE_SOURCES, EVENTS, EVENT_KEYS, GROUPS, VARS, actionDef, eventDef, partOf, type ActionDef, type InputDef, type ActionType, type DateSource, type EventKey, type Group } from "@/lib/flows/registry";
import { walkSteps, type Audience, type FlowDef, type FlowIssue, type FlowStep, type FlowTrigger } from "@/lib/flows/types";
import { publishFlowAction, saveFlowAction } from "../actions";
import { Switch } from "../list-controls";
import { Conditions, Pick, Row, StepInput, TagInput, inp, useL, useVars, type BuilderData } from "./parts";

const ICON: Record<Group, IconName> = { contacts: "contacts", messages: "chat", cards: "work", tasks: "tasks", forms: "forms", finance: "finance", team: "bell", control: "clockface" };
const GROUP_ORDER: Group[] = ["messages", "finance", "contacts", "cards", "tasks", "team", "control"];

type Ctx = { data: BuilderData; def: FlowDef; issues: FlowIssue[]; open: string | null; setOpen: (id: string | null) => void; no: (id: string) => number; disabled: boolean; newId: () => string };

export function FlowBuilder({ id, name: name0, def: def0, issues: issues0, data, canWrite, canPublish, version, changed }: { id: string; name: string; def: FlowDef; issues: FlowIssue[]; data: BuilderData; canWrite: boolean; canPublish: boolean; version: number | null; changed: boolean }) {
  const t = useTranslations("flows");
  const router = useRouter();
  const [name, setName] = useState(name0);
  const [def, setDef] = useState(def0);
  const [saved, setSaved] = useState(() => JSON.stringify([name0, def0]));
  const [server, setServer] = useState(issues0);
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const dirty = JSON.stringify([name, def]) !== saved;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // The same checks as the server, live; «deleted» can only be known there, so it stays until the next save.
  const issues = useMemo(() => [...issuesOf(def), ...server.filter((i) => i.code === "missing" || (i.code === "not_in_plan" && (i.stepId ? def.steps.length > 0 && [...walkSteps(def.steps)].some((x) => x.id === i.stepId) : def.trigger.kind === "schedule" || def.trigger.kind === "date")))], [def, server]);
  const steps = [...walkSteps(def.steps)];
  const no = (sid: string) => steps.findIndex((x) => x.id === sid) + 1;
  const newId = () => {
    const used = new Set(steps.map((x) => x.id));
    let n = steps.length + 1;
    while (used.has(`s${n}`)) n++;
    return `s${n}`;
  };
  const set = (p: Partial<FlowDef>) => { setDef((d) => ({ ...d, ...p })); setMsg(null); };
  const opt = (p: Partial<FlowDef["options"]>) => set({ options: { ...def.options, ...p } });
  const ctx: Ctx = { data, def, issues, open, setOpen, no, disabled: !canWrite, newId };

  const save = (publish: boolean) => start(async () => {
    const v = { name, def };
    if (publish) {
      const r = await publishFlowAction(id, v);
      if (r.ok) setMsg({ ok: true, text: t("published", { n: r.version }) });
      else { setMsg({ ok: false, text: r.error }); setServer(r.issues ?? []); }
      if (r.ok) setServer([]);
      if (r.ok || r.issues) setSaved(JSON.stringify([name, def]));
    } else {
      const r = await saveFlowAction(id, v);
      if (r.ok) { setServer(r.issues); setSaved(JSON.stringify([name, def])); setMsg({ ok: true, text: t("saved") }); }
      else setMsg({ ok: false, text: r.error });
    }
    router.refresh();
  });

  return (
    <div className="flex flex-col gap-4 pb-28">
      {version && (changed || dirty) && !msg && <p className="text-sm text-warn">{t("unpublished", { n: version })}</p>}
      <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-4">
        <Row label={t("name")}><input value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setMsg(null); }} className={`${inp} text-lg font-bold`} /></Row>

        <Card title={t("starts")}>
          <TriggerForm t0={def.trigger} onChange={(trigger) => set({ trigger })} data={data} />
          <Issues list={issues.filter((i) => !i.stepId && i.code !== "no_steps")} />
        </Card>
        <Entry def={def} set={set} data={data} no={no} />

        <section className="flex flex-col gap-2">
          <h2 className="font-bold">{t("steps")}</h2>
          <StepList steps={def.steps} onChange={(s) => set({ steps: s })} ctx={ctx} depth={1} />
          {!def.steps.length && <Issues list={issues.filter((i) => i.code === "no_steps")} />}
        </section>

        <Card title={t("options")}>
          <Row label={t("reentry")}><Pick label={t("reentry")} empty={null} value={def.options.reentry} onChange={(v) => opt({ reentry: v as FlowDef["options"]["reentry"] })} options={(["always", "not_while_running", "once"] as const).map((x) => ({ value: x, label: t(`re_${x}`) }))} /></Row>
          <StopOn value={def.options.stopOn} onChange={(stopOn) => opt({ stopOn })} data={data} />
          {!data.off.includes("finance") && !data.off.includes("flows_finance") && (
            <div className="flex items-start gap-3">
              <div className="flex-1"><p className="text-sm font-semibold">{t("allowFinance")}</p><p className="text-xs text-subtle">{t("allowFinanceHelp")}</p></div>
              <Switch on={def.options.allowFinance} disabled={!canWrite} label={t("allowFinance")} onChange={(allowFinance) => opt({ allowFinance })} />
            </div>
          )}
        </Card>
      </fieldset>

      {canWrite && (
        <div className="fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-20 border-t border-line bg-surface px-4 py-3 md:sticky md:bottom-0 md:rounded-[14px] md:border">
          <div className="flex flex-wrap items-center gap-2">
            <p role="status" className={`min-w-0 flex-1 basis-full text-sm sm:basis-0 ${msg && !msg.ok ? "text-danger" : issues.length ? "text-warn" : "text-muted"}`}>
              {msg?.text ?? (issues.length ? `${t("issues")} (${issues.length})` : dirty ? t("unsaved") : t("ready"))}
            </p>
            <button type="button" disabled={pending || !dirty} onClick={() => save(false)} className="h-11 flex-1 rounded-[10px] border border-line px-4 text-sm font-semibold disabled:opacity-50 sm:flex-none">{t("saveDraft")}</button>
            {canPublish && <button type="button" disabled={pending || (!dirty && !changed)} onClick={() => save(true)} className="h-11 flex-1 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-50 sm:flex-none">{version ? t("publishNew") : t("publish")}</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="flex min-w-0 flex-col gap-3 rounded-[14px] border border-line bg-surface p-4"><h2 className="font-bold">{title}</h2>{children}</section>;
}

function Issues({ list, inputs = [] }: { list: FlowIssue[]; inputs?: readonly InputDef[] }) {
  const L = useL();
  const words = [...new Set(list.map((i) => {
    const input = inputs.find((x) => x.key === i.field);
    const v = VARS.find((x) => x.key === i.field);
    const what = input ? L(input) : i.code === "unknown_var" || i.code === "condition_value" ? (v ? L(v) : i.field) : "";
    return `${ISSUE_TEXT[i.code] ? L(ISSUE_TEXT[i.code]) : i.code}${what ? `: ${what}` : ""}`;
  }))];
  return words.length ? <ul className="flex flex-col gap-1">{words.map((w) => <li key={w} className="text-sm text-warn">{w}</li>)}</ul> : null;
}

function Entry({ def, set, data, no }: { def: FlowDef; set: (p: Partial<FlowDef>) => void; data: BuilderData; no: (id: string) => number }) {
  const t = useTranslations("flows");
  const refs = triggerRefs(def.trigger);
  const vars = useVars(data, { refs, outs: [] }, no);
  return (
    <Card title={t("only")}>
      {!def.conditions.length && <p className="text-sm text-muted">{t("onlyHelp")}</p>}
      <Conditions match={def.match} conditions={def.conditions} onChange={set} vars={vars} tags={data.tags} hasContact={refs.includes("contact")} />
    </Card>
  );
}

function StopOn({ value, onChange, data }: { value: EventKey[]; onChange: (v: EventKey[]) => void; data: BuilderData }) {
  const t = useTranslations("flows");
  const L = useL();
  const left = EVENT_KEYS.filter((e) => !value.includes(e) && eventDef(e)!.refs.length && !data.off.includes(EVENTS[e].feature));
  return (
    <div className="flex flex-col gap-2">
      <Row label={t("stopOn")} help={t("stopOnHelp")}><Pick label={t("addStopOn")} empty={t("addStopOn")} value="" onChange={(v) => v && onChange([...value, v as EventKey])} options={left.map((e) => ({ value: e, label: L(EVENTS[e]) }))} /></Row>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((e) => (
            <li key={e} className="flex items-center gap-1 rounded-full bg-line-soft ps-3 text-sm">
              {L(EVENTS[e])}
              <button type="button" aria-label={`${t("remove")}: ${L(EVENTS[e])}`} onClick={() => onChange(value.filter((x) => x !== e))} className="flex h-9 w-9 items-center justify-center text-subtle hover:text-danger"><Icon name="close" size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- start */
function TriggerForm({ t0, onChange, data }: { t0: FlowTrigger; onChange: (t: FlowTrigger) => void; data: BuilderData }) {
  const t = useTranslations("flows");
  const L = useL();
  const locale = useLocale();
  const kinds = ([["event", t("k_event")], ["schedule", t("k_schedule")], ["date", t("k_date")], ["manual", t("k_manual")]] as const).filter(([k]) => k === t0.kind || !data.off.includes("flows_time") || k === "event" || k === "manual");
  const fresh: Record<FlowTrigger["kind"], FlowTrigger> = {
    event: { kind: "event", event: "contact.created" },
    schedule: { kind: "schedule", freq: "monthly", day: 1, time: "09:00", audience: { kind: "none" } },
    date: { kind: "date", source: "contact_field", offsetDays: 0, time: "09:00", repeat: "none" },
    manual: { kind: "manual" },
  };
  const dayName = (d: number) => new Intl.DateTimeFormat(locale === "en" ? "en" : "ar", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2027, 0, 3 + d)));
  const monthName = (m: number) => new Intl.DateTimeFormat(locale === "en" ? "en" : "ar-AE", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2027, m - 1, 1)));
  const dateFields = data.fields.filter((f) => f.type === "date").map((f) => ({ value: f.key, label: f.name }));
  const typeOptions = data.types.map((x) => ({ value: x.key, label: x.name }));

  const time = (v: string, set: (v: string) => void) => <Row label={t("time")}><input type="time" value={v} onChange={(e) => set(e.target.value)} className={inp} /></Row>;
  let form: React.ReactNode = null;
  if (t0.kind === "event") {
    const e = eventDef(t0.event)!;
    const f = t0.filter ?? {};
    const setF = (k: string, v: string) => onChange({ ...t0, filter: { ...f, [k]: v } });
    const type = data.types.find((x) => x.key === f.typeKey);
    const opts = { form: data.forms.map((x) => ({ value: x.id, label: x.name })), type: typeOptions, stage: (type?.stages ?? []).map((x) => ({ value: x.key, label: x.name })), status: ["open", "won", "lost", "abandoned"].map((x) => ({ value: x, label: t(`c_${x}` as "c_open") })), person: data.people.map((x) => ({ value: x.id, label: x.name })), number: data.numbers.map((x) => ({ value: x.id, label: x.name })) };
    form = (
      <>
        <Row label={t("event")} help={L(e.desc)}>
          <select value={t0.event} onChange={(x) => onChange({ kind: "event", event: x.target.value as EventKey })} className={inp}>
            {(Object.keys(GROUPS) as Group[]).map((g) => {
              const list = EVENT_KEYS.filter((k) => EVENTS[k].group === g && !data.off.includes(EVENTS[k].feature));
              return list.length ? <optgroup key={g} label={L(GROUPS[g])}>{list.map((k) => <option key={k} value={k}>{L(EVENTS[k])}</option>)}</optgroup> : null;
            })}
          </select>
        </Row>
        {(e.filters ?? []).filter((x) => x.kind !== "stage" || type).map((x) => <Row key={x.key} label={t(`f_${x.kind}`)}><Pick label={t(`f_${x.kind}`)} empty={t("any")} value={f[x.key] ?? ""} onChange={(v) => setF(x.key, v)} options={opts[x.kind]} /></Row>)}
      </>
    );
  } else if (t0.kind === "schedule") {
    const a = t0.audience;
    const setA = (audience: Audience) => onChange({ ...t0, audience });
    const type = a.kind === "cards" ? data.types.find((x) => x.key === a.typeKey) : undefined;
    form = (
      <>
        <Row label={t("freq")}><Pick label={t("freq")} empty={null} value={t0.freq} onChange={(freq) => onChange({ ...t0, freq: freq as typeof t0.freq })} options={(["once", "daily", "weekly", "monthly", "yearly"] as const).map((x) => ({ value: x, label: t(x) }))} /></Row>
        {t0.freq === "once" && <Row label={t("date")}><DateInput value={t0.date ?? ""} onChange={(date) => onChange({ ...t0, date })} className={inp} /></Row>}
        {t0.freq === "weekly" && (
          <div role="group" aria-label={t("weekly")} className="flex flex-wrap gap-2">
            {[0, 1, 2, 3, 4, 5, 6].map((d) => {
              const on = t0.weekdays?.includes(d) ?? false;
              return <button key={d} type="button" aria-pressed={on} onClick={() => onChange({ ...t0, weekdays: on ? t0.weekdays!.filter((x) => x !== d) : [...(t0.weekdays ?? []), d].sort() })} className={`h-10 rounded-[10px] border px-3 text-sm ${on ? "border-brand bg-brand text-brand-ink" : "border-line"}`}>{dayName(d)}</button>;
            })}
          </div>
        )}
        {(t0.freq === "monthly" || t0.freq === "yearly") && (
          <div className="grid grid-cols-2 gap-3">
            {t0.freq === "yearly" && <Row label={t("month")}><Pick label={t("month")} empty={null} value={String(t0.month ?? 1)} onChange={(v) => onChange({ ...t0, month: Number(v) })} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: monthName(i + 1) }))} /></Row>}
            <Row label={t("day")} help={(t0.day ?? 1) > 28 ? t("day31") : undefined}><Pick label={t("day")} empty={null} value={String(t0.day ?? 1)} onChange={(v) => onChange({ ...t0, day: Number(v) })} options={Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} /></Row>
          </div>
        )}
        {time(t0.time, (v) => onChange({ ...t0, time: v }))}
        <Row label={t("for")} help={a.kind === "none" ? undefined : t("audienceMax")}>
          <Pick label={t("for")} empty={null} value={a.kind} onChange={(k) => setA(k === "tag" ? { kind: "tag", tag: "" } : k === "list" ? { kind: "list", listId: "" } : k === "cards" ? { kind: "cards", typeKey: "" } : { kind: "none" })} options={(["tag", "list", "cards", "none"] as const).filter((k) => k !== "cards" || !data.off.includes("work")).map((x) => ({ value: x, label: t(`a_${x}`) }))} />
        </Row>
        {a.kind === "tag" && <TagInput label={t("tagVar")} value={a.tag} tags={data.tags} onChange={(tag) => setA({ kind: "tag", tag })} />}
        {a.kind === "list" && <Pick label={t("a_list")} value={a.listId} onChange={(listId) => setA({ kind: "list", listId })} options={data.lists.map((x) => ({ value: x.id, label: x.name }))} />}
        {a.kind === "cards" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Pick label={t("f_type")} value={a.typeKey} onChange={(typeKey) => setA({ kind: "cards", typeKey })} options={typeOptions} />
            <Pick label={t("f_stage")} empty={`${t("f_stage")}: ${t("any")}`} value={a.stage ?? ""} onChange={(stage) => setA({ ...a, stage })} options={(type?.stages ?? []).map((x) => ({ value: x.key, label: x.name }))} />
          </div>
        )}
      </>
    );
  } else if (t0.kind === "date") {
    const when = t0.offsetDays < 0 ? "before" : t0.offsetDays > 0 ? "after" : "same";
    const cardDates = (data.types.find((x) => x.key === t0.typeKey)?.fields ?? []).filter((f) => f.type === "date").map((f) => ({ value: f.key, label: f.name }));
    const own = t0.source === "contact_field" || t0.source === "card_field";
    form = (
      <>
        <Row label={t("source")}><Pick label={t("source")} empty={null} value={t0.source} onChange={(source) => onChange({ ...t0, source: source as DateSource, field: undefined, typeKey: undefined, repeat: "none" })} options={(Object.keys(DATE_SOURCES) as DateSource[]).filter((k) => !(data.off.includes("finance") && (k === "invoice_due" || k === "quote_valid")) && !(data.off.includes("work") && k === "card_field")).map((k) => ({ value: k, label: L(DATE_SOURCES[k]) }))} /></Row>
        {t0.source === "card_field" && <Row label={t("f_type")}><Pick label={t("f_type")} value={t0.typeKey ?? ""} onChange={(typeKey) => onChange({ ...t0, typeKey, field: undefined })} options={typeOptions} /></Row>}
        {own && <Row label={t("field")}><Pick label={t("field")} value={t0.field ?? ""} onChange={(field) => onChange({ ...t0, field })} options={t0.source === "contact_field" ? dateFields : cardDates} /></Row>}
        <div className="grid grid-cols-2 gap-3">
          <Row label={t("offset")}><Pick label={t("offset")} empty={null} value={when} onChange={(w) => onChange({ ...t0, offsetDays: w === "same" ? 0 : (w === "before" ? -1 : 1) * (Math.abs(t0.offsetDays) || 1) })} options={[{ value: "before", label: t("before") }, { value: "same", label: t("sameDay") }, { value: "after", label: t("after") }]} /></Row>
          {when !== "same" && <Row label={t("days")}><input type="number" min={1} max={365} inputMode="numeric" value={Math.abs(t0.offsetDays)} onChange={(e) => onChange({ ...t0, offsetDays: (when === "before" ? -1 : 1) * Math.min(365, Math.max(1, Number(e.target.value) || 1)) })} className={inp} /></Row>}
        </div>
        {time(t0.time, (v) => onChange({ ...t0, time: v }))}
        {own && <Row label={t("repeat")}><Pick label={t("repeat")} empty={null} value={t0.repeat} onChange={(r) => onChange({ ...t0, repeat: r as typeof t0.repeat })} options={(["none", "monthly", "yearly"] as const).map((x) => ({ value: x, label: t(`r_${x}`) }))} /></Row>}
      </>
    );
  } else form = <p className="text-sm text-muted">{t("manualHelp")}</p>;

  return (
    <>
      <div role="radiogroup" aria-label={t("starts")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kinds.map(([k, label]) => (
          <button key={k} type="button" role="radio" aria-checked={t0.kind === k} onClick={() => t0.kind !== k && onChange(fresh[k])} className={`min-h-11 rounded-[10px] border px-2 py-2 text-sm font-semibold ${t0.kind === k ? "border-brand bg-brand-soft text-brand-dark" : "border-line text-muted"}`}>{label}</button>
        ))}
      </div>
      {form}
    </>
  );
}

/* ---------------------------------------------------------------- steps */
function blank(type: ActionType, id: string): FlowStep {
  const a: ActionDef = ACTIONS[type];
  const w = Object.fromEntries(a.inputs.filter((i) => i.default !== undefined).map((i) => [i.key, Array.isArray(i.default) ? i.default : String(i.default)]));
  if (a.inputs.some((i) => i.kind === "lines")) w.lines = [{ itemId: "", description: "", qty: "1", price: "" }];
  return { id, type, with: w, onError: "stop", ...(type === "if" ? { match: "all" as const, conditions: [{ field: "", op: "eq" as const, value: "" }], then: [], else: [] } : {}) };
}

function StepList({ steps, onChange, ctx, depth }: { steps: FlowStep[]; onChange: (s: FlowStep[]) => void; ctx: Ctx; depth: number }) {
  const t = useTranslations("flows");
  const [adding, setAdding] = useState<number | null>(null);
  const insert = (at: number, type: ActionType) => {
    const st = blank(type, ctx.newId());
    onChange([...steps.slice(0, at), st, ...steps.slice(at)]);
    setAdding(null);
    ctx.setOpen(st.id);
  };
  const move = (i: number, by: number) => {
    const s = [...steps];
    [s[i], s[i + by]] = [s[i + by], s[i]];
    onChange(s);
  };
  return (
    <div className="flex min-w-0 flex-col">
      <ol className="flex min-w-0 flex-col">
        {steps.map((st, i) => (
          <li key={st.id} className="flex min-w-0 flex-col">
            <StepCard step={st} ctx={ctx} depth={depth} onChange={(x) => onChange(steps.map((y, j) => (j === i ? x : y)))} onRemove={() => onChange(steps.filter((_, j) => j !== i))} onUp={i > 0 ? () => move(i, -1) : undefined} onDown={i < steps.length - 1 ? () => move(i, 1) : undefined} />
            <span aria-hidden className="ms-7 h-4 w-0.5 bg-line" />
          </li>
        ))}
      </ol>
      {!ctx.disabled &&
        (adding === null ? (
          <button type="button" onClick={() => setAdding(steps.length)} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-brand/50 text-sm font-semibold text-brand hover:bg-brand-soft"><Icon name="plus" size={16} />{t("addStep")}</button>
        ) : (
          <StepPicker off={ctx.data.off} allowIf={depth < 5} onPick={(type) => insert(adding, type)} onClose={() => setAdding(null)} />
        ))}
    </div>
  );
}

function StepPicker({ off, allowIf, onPick, onClose }: { off: string[]; allowIf: boolean; onPick: (t: ActionType) => void; onClose: () => void }) {
  const t = useTranslations("flows");
  const L = useL();
  const [q, setQ] = useState("");
  const all = (Object.entries(ACTIONS) as [ActionType, ActionDef][]).filter(([k, a]) => !(a.feature && off.includes(a.feature)) && !off.includes(partOf(k) ?? "") && (k !== "if" || allowIf) && (!q.trim() || `${a.ar} ${a.en} ${a.desc.ar} ${a.desc.en}`.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-brand bg-surface p-3">
      <div className="flex gap-2">
        <input autoFocus aria-label={t("findStep")} placeholder={t("findStep")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && onClose()} className={inp} />
        <button type="button" aria-label={t("remove")} onClick={onClose} className="w-10 shrink-0 text-subtle"><Icon name="close" size={16} /></button>
      </div>
      {!all.length && <p className="p-2 text-sm text-muted">{t("noneFound")}</p>}
      <div className="flex max-h-96 flex-col gap-2 overflow-y-auto">
        {GROUP_ORDER.map((g) => {
          const list = all.filter(([, a]) => a.group === g);
          return list.length ? (
            <div key={g}>
              <p className="px-2 py-1 text-xs font-semibold text-subtle">{L(GROUPS[g])}</p>
              {list.map(([k, a]) => (
                <button key={k} type="button" onClick={() => onPick(k)} className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-start hover:bg-brand-soft">
                  <span className="mt-0.5 text-brand"><Icon name={ICON[g]} size={18} /></span>
                  <span className="flex min-w-0 flex-col"><span className="font-semibold">{L(a)}</span><span className="text-xs text-muted">{L(a.desc)}</span></span>
                </button>
              ))}
            </div>
          ) : null;
        })}
      </div>
    </div>
  );
}

/** One line that says what a closed step will do. */
function useSummary(data: BuilderData) {
  const L = useL();
  return (st: FlowStep): string => {
    const a = actionDef(st.type)!;
    const name = (kind: string, v: string) => {
      if (kind === "template") return data.templates.find((x) => x.id === v)?.name;
      if (kind === "type") return data.types.find((x) => x.key === v)?.name;
      if (kind === "stage") return data.types.flatMap((x) => x.stages).find((x) => x.key === v)?.name;
      if (kind === "expense_account") return data.accounts.find((x) => x.id === v)?.name;
      if (kind === "person") return data.people.find((x) => x.id === v)?.name;
      return v;
    };
    if (st.type === "wait") return `${st.with.amount ?? ""} ${L(a.inputs[1].options!.find((o) => o.value === st.with.unit) ?? { ar: "", en: "" })}`;
    const lines = st.with.lines as { itemId?: string; description?: string }[] | undefined;
    if (lines) return lines.map((l) => data.items.find((x) => x.id === l.itemId)?.name || l.description).filter(Boolean).join("، ");
    const i = a.inputs.find((x) => ["text", "line", "template", "type", "stage", "tag", "expense_account", "person"].includes(x.kind) && st.with[x.key]);
    return i ? (name(i.kind, String(st.with[i.key])) ?? "").replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, k: string) => {
      const v = VARS.find((x) => x.key === k);
      return `[${v ? L(v) : (data.fields.find((f) => k === `contact.field.${f.key}`)?.name ?? "…")}]`;
    }) : "";
  };
}

function StepCard({ step, onChange, onRemove, onUp, onDown, ctx, depth }: { step: FlowStep; onChange: (s: FlowStep) => void; onRemove: () => void; onUp?: () => void; onDown?: () => void; ctx: Ctx; depth: number }) {
  const t = useTranslations("flows");
  const L = useL();
  const a = actionDef(step.type)!;
  const mine = ctx.issues.filter((i) => i.stepId === step.id);
  const isOpen = ctx.open === step.id;
  const have = useMemo(() => haveBefore(ctx.def, step.id), [ctx.def, step.id]);
  const vars = useVars(ctx.data, have, ctx.no);
  const summary = useSummary(ctx.data)(step);
  const icon = "flex h-10 w-10 items-center justify-center rounded-lg text-subtle hover:bg-line-soft disabled:opacity-30";
  return (
    <div className={`min-w-0 rounded-xl border bg-surface ${mine.length ? "border-amber-400" : isOpen ? "border-brand" : "border-line"}`}>
      <button type="button" aria-expanded={isOpen} onClick={() => ctx.setOpen(isOpen ? null : step.id)} className="flex w-full min-w-0 items-center gap-3 px-3 py-3 text-start">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${a.group === "control" ? "bg-violet-100 text-violet-800" : "bg-brand-tint text-brand-dark"}`}><Icon name={ICON[a.group]} size={17} /></span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-semibold">{ctx.no(step.id)}. {L(a)}</span>
          {!isOpen && summary && <span className="truncate text-sm text-muted">{summary}</span>}
        </span>
        <span className={`text-subtle transition ${isOpen ? "rotate-180" : ""}`}><Icon name="chevron" size={18} /></span>
      </button>
      {mine.length > 0 && <div className="px-3 pb-3"><Issues list={mine} inputs={a.inputs} /></div>}
      {isOpen && (
        <div className="flex min-w-0 flex-col gap-3 border-t border-line-soft p-3">
          <p className="text-sm text-muted">{L(a.desc)}</p>
          {a.inputs.map((i) => (
            <div key={i.key} className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-semibold">{L(i)}</span>
              <StepInput def={i} value={step.with[i.key]} onChange={(v) => onChange({ ...step, with: { ...step.with, [i.key]: v } })} data={ctx.data} vars={vars} />
              {i.help && <span className="text-xs text-subtle">{L(i.help)}</span>}
            </div>
          ))}
          {step.type === "if" && <Conditions match={step.match ?? "all"} conditions={step.conditions ?? []} onChange={(p) => onChange({ ...step, ...p })} vars={vars} tags={ctx.data.tags} hasContact={have.refs.includes("contact")} />}
          {a.group !== "control" && <Row label={t("onError")}><Pick label={t("onError")} empty={null} value={step.onError ?? "stop"} onChange={(v) => onChange({ ...step, onError: v as "stop" | "continue" })} options={[{ value: "stop", label: t("stop") }, { value: "continue", label: t("continue") }]} /></Row>}
          <div className="flex justify-end gap-1">
            <button type="button" aria-label={t("up")} disabled={!onUp} onClick={onUp} className={`${icon} rotate-180`}><Icon name="chevron" size={18} /></button>
            <button type="button" aria-label={t("down")} disabled={!onDown} onClick={onDown} className={icon}><Icon name="chevron" size={18} /></button>
            <button type="button" aria-label={t("removeStep")} onClick={onRemove} className={`${icon} hover:text-danger`}><Icon name="trash" size={18} /></button>
          </div>
        </div>
      )}
      {step.type === "if" && (
        <div className="flex min-w-0 flex-col gap-3 border-t border-line-soft p-3">
          {(["then", "else"] as const).map((b) => (
            <div key={b} className={`flex min-w-0 flex-col gap-2 border-s-2 ps-3 ${b === "then" ? "border-emerald-500" : "border-gray-400"}`}>
              <span className="text-sm font-bold">{t(b === "then" ? "branchYes" : "branchNo")}</span>
              <StepList steps={step[b] ?? []} onChange={(s) => onChange({ ...step, [b]: s })} ctx={ctx} depth={depth + 1} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
