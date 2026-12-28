/** Cleaning and checking a flow's definition (client-safe: the builder shows the same issues live). */
import { DATE_SOURCES, EVENTS, OPS, VARS, actionDef, eventDef, type ActionType, type DateSource, type EventKey, type Ref } from "./registry";
import { DAY, TIME, isRealDay } from "./time";
import { walkSteps, type Audience, type FlowCond, type FlowCursor, type FlowDef, type FlowIssue, type FlowStep, type FlowTrigger } from "./types";

export const MAX_STEPS = 100;
export const MAX_NESTING = 5;

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max = 4000) => (typeof v === "string" ? v.slice(0, max) : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
const int = (v: unknown, min: number, max: number, d: number) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Math.min(max, Math.max(min, Math.trunc(Number(v)))) : d);
const pick = <X extends string>(v: unknown, of: readonly X[], d: X): X => (of.includes(v as X) ? (v as X) : d);

function cleanConds(v: unknown): FlowCond[] {
  return (Array.isArray(v) ? v : []).slice(0, 50).map((c) => {
    const o = obj(c);
    return { field: str(o.field, 120), op: str(o.op, 20) as FlowCond["op"], ...(o.value === undefined ? {} : { value: str(o.value, 500) }) };
  });
}

function cleanAudience(v: unknown): Audience {
  const o = obj(v);
  if (o.kind === "list") return { kind: "list", listId: str(o.listId, 60) };
  if (o.kind === "tag") return { kind: "tag", tag: str(o.tag, 100) };
  if (o.kind === "cards") return { kind: "cards", typeKey: str(o.typeKey, 100), ...(str(o.stage, 100) ? { stage: str(o.stage, 100) } : {}) };
  return { kind: "none" };
}

function cleanTrigger(v: unknown): FlowTrigger {
  const o = obj(v);
  const time = str(o.time, 5) || "09:00";
  if (o.kind === "manual") return { kind: "manual" };
  if (o.kind === "schedule")
    return {
      kind: "schedule",
      freq: pick(o.freq, ["once", "daily", "weekly", "monthly", "yearly"] as const, "monthly"),
      time,
      ...(o.date ? { date: str(o.date, 10) } : {}),
      weekdays: [...new Set((Array.isArray(o.weekdays) ? o.weekdays : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort(),
      day: int(o.day, 1, 31, 1),
      month: int(o.month, 1, 12, 1),
      audience: cleanAudience(o.audience),
    };
  if (o.kind === "date")
    return {
      kind: "date",
      source: pick(o.source, Object.keys(DATE_SOURCES) as DateSource[], "contact_field"),
      ...(o.field ? { field: str(o.field, 100) } : {}),
      ...(o.typeKey ? { typeKey: str(o.typeKey, 100) } : {}),
      offsetDays: int(o.offsetDays, -365, 365, 0),
      time,
      repeat: pick(o.repeat, ["none", "monthly", "yearly"] as const, "none"),
    };
  const event = (typeof o.event === "string" && o.event in EVENTS ? o.event : "contact.created") as EventKey;
  const allowed = eventDef(event)?.filters?.map((f) => f.key) ?? [];
  const filter = Object.fromEntries(Object.entries(obj(o.filter)).filter(([k, x]) => allowed.includes(k) && str(x, 100)).map(([k, x]) => [k, str(x, 100)]));
  return { kind: "event", event, ...(Object.keys(filter).length ? { filter } : {}) };
}

function cleanSteps(v: unknown, seen: Set<string>, depth: number): FlowStep[] {
  if (depth > MAX_NESTING) return [];
  const out: FlowStep[] = [];
  for (const raw of Array.isArray(v) ? v : []) {
    if (seen.size >= MAX_STEPS) break;
    const o = obj(raw);
    const def = actionDef(str(o.type, 40));
    if (!def) continue;
    let id = /^[a-z0-9_]{1,20}$/.test(str(o.id, 20)) ? str(o.id, 20) : "";
    for (let i = seen.size + 1; !id || seen.has(id); i++) id = `s${i}`;
    seen.add(id);
    const given = obj(o.with);
    const w: Record<string, unknown> = {};
    for (const i of def.inputs) {
      const x = given[i.key];
      if (x === undefined || x === null) continue;
      if (i.kind === "people") w[i.key] = (Array.isArray(x) ? x : []).slice(0, 100).map((p) => str(p, 60)).filter(Boolean);
      else if (i.kind === "lines")
        w[i.key] = (Array.isArray(x) ? x : []).slice(0, 50).map((l) => {
          const r = obj(l);
          return { itemId: str(r.itemId, 60), description: str(r.description, 500), qty: str(r.qty, 60), price: str(r.price, 60) };
        });
      else w[i.key] = str(x);
    }
    const st: FlowStep = { id, type: o.type as ActionType, with: w, onError: o.onError === "continue" ? "continue" : "stop" };
    if (st.type === "if") Object.assign(st, { match: pick(o.match, ["all", "any"] as const, "all"), conditions: cleanConds(o.conditions), then: cleanSteps(o.then, seen, depth + 1), else: cleanSteps(o.else, seen, depth + 1) });
    out.push(st);
  }
  return out;
}

/** Rebuilds a definition from untrusted input, keeping only what the registry knows. */
export function cleanDef(raw: unknown): FlowDef {
  const o = obj(raw);
  const opt = obj(o.options);
  return {
    trigger: cleanTrigger(o.trigger),
    match: pick(o.match, ["all", "any"] as const, "all"),
    conditions: cleanConds(o.conditions),
    steps: cleanSteps(o.steps, new Set(), 1),
    options: {
      reentry: pick(opt.reentry, ["always", "once", "not_while_running"] as const, "always"),
      allowFinance: opt.allowFinance === true,
      stopOn: [...new Set((Array.isArray(opt.stopOn) ? opt.stopOn : []).filter((e) => typeof e === "string" && e in EVENTS))] as EventKey[],
    },
  };
}

/** What a trigger hands to the first step. */
export function triggerRefs(t: FlowTrigger): Ref[] {
  if (t.kind === "event") return [...(eventDef(t.event)?.refs ?? [])];
  if (t.kind === "date") return [...DATE_SOURCES[t.source].refs];
  if (t.kind === "schedule") return t.audience.kind === "none" ? [] : t.audience.kind === "cards" ? ["contact", "card"] : ["contact"];
  return ["contact"]; // started by hand for a customer
}

const REF_WORD: Record<Ref, string> = { contact: "needs_contact", card: "needs_card", doc: "needs_doc", payment: "needs_payment", conversation: "needs_conversation" };
const TOKEN = /\{\{\s*([^{}]+?)\s*\}\}/g;
const LEGACY = new Set(["request.ref", "request.type", "request.stage", "company.legal_name"]);

type Have = { refs: Set<Ref>; outs: Map<string, string[]>; draft: boolean };

function varIssue(key: string, have: Have): boolean {
  if (key.startsWith("form:") || key.startsWith("field.") || key.startsWith("contact.field.")) return !have.refs.has("contact");
  if (key.startsWith("card.field.") || key.startsWith("request.")) return !have.refs.has("card") || (key.startsWith("request.") && !LEGACY.has(key));
  if (key.startsWith("steps.")) {
    const [, id, out] = key.split(".");
    return !have.outs.get(id)?.includes(out);
  }
  if (LEGACY.has(key)) return false;
  const v = VARS.find((x) => x.key === key);
  return !v || (!!v.ref && !have.refs.has(v.ref));
}

function condIssues(conds: FlowCond[], have: Have, stepId?: string): FlowIssue[] {
  const out: FlowIssue[] = [];
  for (const c of conds) {
    const op = OPS.find((o) => o.op === c.op);
    const isTag = c.op === "has_tag" || c.op === "no_tag";
    if (isTag ? !c.value?.trim() : !op || !c.field) out.push({ stepId, code: "bad_condition" });
    else if (!isTag && varIssue(c.field, have)) out.push({ stepId, code: "unknown_var", field: c.field });
    else if (!isTag && op!.value !== false && !c.value?.trim()) out.push({ stepId, code: "condition_value", field: c.field });
    else if (isTag && !have.refs.has("contact")) out.push({ stepId, code: "needs_contact" });
  }
  return out;
}

/** What is available just before a step (for the builder's variable list): refs and earlier results. */
export function haveBefore(def: FlowDef, stepId: string): { refs: Ref[]; outs: { id: string; type: ActionType; key: string }[] } {
  let found: { refs: Ref[]; outs: { id: string; type: ActionType; key: string }[] } = { refs: triggerRefs(def.trigger), outs: [] };
  const types = new Map([...walkSteps(def.steps)].map((x) => [x.id, x.type]));
  issuesOf(def, new Date(), "Asia/Dubai", (st, h) => {
    if (st.id === stepId) found = { refs: [...h.refs], outs: [...h.outs].flatMap(([id, keys]) => keys.map((key) => ({ id, type: types.get(id)!, key }))) };
  });
  return found;
}

/** Everything that would stop this flow from being published. */
export function issuesOf(def: FlowDef, now = new Date(), tz = "Asia/Dubai", onStep?: (st: FlowStep, have: Have) => void): FlowIssue[] {
  const out: FlowIssue[] = [];
  const t = def.trigger;
  if (t.kind === "schedule" || t.kind === "date") {
    if (!TIME.test(t.time)) out.push({ code: "bad_time" });
  }
  if (t.kind === "schedule") {
    if (t.freq === "once" && (!t.date || !isRealDay(t.date))) out.push({ code: "bad_date" });
    else if (t.freq === "once" && t.date! < new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now)) out.push({ code: "past_date" });
    if (t.freq === "weekly" && !t.weekdays?.length) out.push({ code: "no_weekday" });
    if ((t.audience.kind === "list" && !t.audience.listId) || (t.audience.kind === "tag" && !t.audience.tag) || (t.audience.kind === "cards" && !t.audience.typeKey)) out.push({ code: "no_audience" });
  }
  if (t.kind === "date" && t.source.endsWith("_field") && !t.field) out.push({ code: "no_date_field" });
  if (t.kind === "date" && t.source === "card_field" && !t.typeKey) out.push({ code: "no_type" });
  if (!def.steps.length) out.push({ code: "no_steps" });
  const have: Have = { refs: new Set(triggerRefs(t)), outs: new Map(), draft: false };
  out.push(...condIssues(def.conditions, have));

  const walk = (steps: FlowStep[], h: Have): Have | null => {
    let cur: Have | null = h;
    for (const st of steps) {
      if (!cur) { out.push({ stepId: st.id, code: "unreachable" }); continue; }
      onStep?.(st, cur);
      const a = actionDef(st.type)!;
      if (a.needs && !cur.refs.has(a.needs)) out.push({ stepId: st.id, code: REF_WORD[a.needs] });
      if (a.money && !def.options.allowFinance) out.push({ stepId: st.id, code: "finance_off" });
      for (const i of a.inputs) {
        const v = st.with[i.key];
        const lines = i.kind === "lines" && Array.isArray(v) ? (v as Record<string, string>[]) : null;
        const empty = lines ? !lines.length || lines.some((l) => !l.itemId && (!l.description?.trim() || !l.price?.trim())) : Array.isArray(v) ? !v.length : !str(v).trim();
        if (i.required && empty) out.push({ stepId: st.id, code: "required", field: i.key });
        for (const text of lines ? lines.flatMap((l) => Object.values(l)) : [str(v)]) for (const m of text.matchAll(TOKEN)) if (varIssue(m[1], cur)) out.push({ stepId: st.id, code: "unknown_var", field: m[1] });
        if (!empty && (i.kind === "number") && !/\{\{/.test(str(v)) && !Number.isFinite(Number(str(v)))) out.push({ stepId: st.id, code: "bad_number", field: i.key });
      }
      if (st.type === "wait" && !(Number(st.with.amount) > 0)) out.push({ stepId: st.id, code: "bad_number", field: "amount" });
      if (st.type === "wait_until") {
        const d = str(st.with.date).trim();
        if (d && !/\{\{/.test(d) && !DAY.test(d)) out.push({ stepId: st.id, code: "bad_date", field: "date" });
        if (str(st.with.time) && !TIME.test(str(st.with.time))) out.push({ stepId: st.id, code: "bad_time", field: "time" });
      }
      if (["send_doc", "record_payment", "create_delivery", "quote_to_invoice"].includes(st.type) && cur.draft) out.push({ stepId: st.id, code: "issue_first" });
      if (st.type === "stop") { cur = null; continue; }
      if (st.type === "if") {
        out.push(...condIssues(st.conditions ?? [], cur, st.id));
        if (!st.conditions?.length) out.push({ stepId: st.id, code: "no_conditions" });
        const copy = (x: Have): Have => ({ refs: new Set(x.refs), outs: new Map(x.outs), draft: x.draft });
        const ends: Have[] = [walk(st.then ?? [], copy(cur)), walk(st.else ?? [], copy(cur))].filter((x): x is Have => !!x);
        // After the branches meet again only what every surviving branch has is certain.
        cur = !ends.length ? null : ends.reduce((x: Have, y: Have): Have => ({ refs: new Set([...x.refs].filter((r) => y.refs.has(r))), outs: new Map([...x.outs].filter(([k]) => y.outs.has(k))), draft: x.draft || y.draft }));
        continue;
      }
      if (a.gives) cur.refs.add(a.gives);
      if (st.type === "create_quote" || st.type === "create_invoice" || st.type === "quote_to_invoice") cur.draft = true;
      if (st.type === "issue_doc" || st.type === "create_delivery") cur.draft = false;
      if (a.outputs) cur.outs.set(st.id, a.outputs.map((o) => o.key));
    }
    return cur;
  };
  walk(def.steps, have);
  return out;
}

/* ------------------------------------------------------------------ place in the tree */
function listAt(def: FlowDef, c: FlowCursor): FlowStep[] {
  let list = def.steps;
  for (let i = 0; i + 1 < c.length; i += 2) list = list[c[i] as number]?.[c[i + 1] as "then" | "else"] ?? [];
  return list;
}
export const stepAt = (def: FlowDef, c: FlowCursor): FlowStep | undefined => (c.length ? listAt(def, c)[c[c.length - 1] as number] : undefined);

/** The place itself if a step is there, else the next one after climbing out of finished branches; null at the end. */
export function settle(def: FlowDef, c: FlowCursor): FlowCursor | null {
  let cur = c;
  while (!stepAt(def, cur)) {
    if (cur.length < 3) return null;
    cur = [...cur.slice(0, -3), (cur[cur.length - 3] as number) + 1];
  }
  return cur;
}
export const after = (def: FlowDef, c: FlowCursor) => settle(def, [...c.slice(0, -1), (c[c.length - 1] as number) + 1]);

export const ISSUE_TEXT: Record<string, { ar: string; en: string }> = {
  bad_time: { ar: "الساعة غير صحيحة", en: "The time is not valid" },
  bad_date: { ar: "التاريخ غير صحيح", en: "The date is not valid" },
  past_date: { ar: "الموعد مضى، اختر تاريخاً قادماً", en: "That date has passed; choose a coming one" },
  no_weekday: { ar: "اختر يوماً واحداً على الأقل", en: "Choose at least one day" },
  no_audience: { ar: "اختر لمن يعمل المسار", en: "Choose who the flow runs for" },
  no_date_field: { ar: "اختر حقل التاريخ", en: "Choose the date field" },
  no_type: { ar: "اختر سير العمل", en: "Choose the workflow" },
  no_steps: { ar: "أضف خطوة واحدة على الأقل", en: "Add at least one step" },
  no_conditions: { ar: "أضف شرطاً لهذا الفرع", en: "Add a condition to this branch" },
  bad_condition: { ar: "شرط غير مكتمل", en: "A condition is not complete" },
  condition_value: { ar: "اكتب قيمة الشرط", en: "Give the condition a value" },
  unknown_var: { ar: "متغير غير متاح في هذا الموضع", en: "A variable that is not available here" },
  required: { ar: "حقل مطلوب", en: "Required" },
  bad_number: { ar: "رقم غير صحيح", en: "Not a valid number" },
  unreachable: { ar: "لا يصل المسار إلى هذه الخطوة، لأنه ينتهي قبلها", en: "The flow ends before this step" },
  needs_contact: { ar: "تحتاج عميلاً، والبداية المختارة لا تحدد عميلاً", en: "Needs a customer, and this start doesn't give one" },
  needs_card: { ar: "تحتاج بطاقة: ابدأ من حدث بطاقة أو أضف «إنشاء بطاقة» قبلها", en: "Needs a card: start from a card event, or create one first" },
  needs_doc: { ar: "تحتاج مستنداً: ابدأ من حدث مالي أو أنشئ عرضاً أو فاتورة قبلها", en: "Needs a document: start from a finance event, or create one first" },
  needs_payment: { ar: "تحتاج دفعة: ابدأ من «تسجيل دفعة» أو سجّلها قبلها", en: "Needs a payment: start from Payment recorded, or record one first" },
  needs_conversation: { ar: "تحتاج رسالة واردة", en: "Needs an incoming message" },
  issue_first: { ar: "المستند ما زال مسودة: أضف «إصدار المستند» قبل هذه الخطوة", en: "The document is still a draft: add Issue the document before this step" },
  finance_off: { ar: "خطوة تسجل حركة مالية: فعّل السماح بذلك في خيارات المسار", en: "Posts to the books: allow it in the flow's options" },
  not_in_plan: { ar: "غير متاح في باقة شركتك", en: "Not in your company's package" },
  missing: { ar: "العنصر المختار محذوف، اختر غيره", en: "What was chosen no longer exists; choose another" },
};
