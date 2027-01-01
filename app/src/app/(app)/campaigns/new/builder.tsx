"use client";
import { DateInput } from "@/components/date-input";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { useDates } from "@/lib/use-dates";
import { startPicking } from "@/lib/client/campaign-target";
import { createCampaignAction, launchSummaryAction, previewMessageAction, testSendAction, updateDraftAction } from "../actions";
import { PhoneInput } from "@/components/phone-input";

type Template = { id: string; name: string; bodyAr: string; bodyEn: string; attachmentName: string | null; attachmentMime: string | null };
type Media = { file: File | null; url: string; mime: string; name: string; templateId?: string; /** The draft's own saved file. */ saved?: boolean };
export type Draft = {
  id: string;
  name: string;
  templateId: string | null;
  bodyAr: string;
  bodyEn: string;
  media: { mime: string; name: string } | null;
  audience: { tags?: string[]; ownerUserId?: string | null; activeDays?: number | null; contactIds?: string[]; contactQuery?: string; extraIds?: string[]; extraQueries?: string[] };
  numberId: string | null;
  sendFrom?: "number" | "owner";
  ownerNumbers?: string[];
  ownerOnly?: boolean;
  startAt: string | null;
  schedule: { mode: "now" | "scheduled" | "drip"; endAt?: string | null; days?: string[]; from?: string; to?: string; batchSize?: number; waitMin?: number; waitMax?: number; gapMin?: number; gapMax?: number; dailyCap?: number } | null;
};
/** ISO time → the value a datetime-local box takes (local time). */
const localInput = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
type Preview = Awaited<ReturnType<typeof previewMessageAction>>;

const input = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";
const ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,video/3gpp,application/pdf";
const LIMIT_MB: Record<string, number> = { image: 5, video: 16, document: 20 };
const kindOf = (mime: string) => (mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : "document");

/** WhatsApp's own formatting (*bold*, _italic_, ~strike~), shown the way the customer will see it. */
function waText(text: string): ReactNode[] {
  return text.split("\n").map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g).map((part, k) => {
        if (/^\*[^*]+\*$/.test(part)) return <strong key={k}>{part.slice(1, -1)}</strong>;
        if (/^_[^_]+_$/.test(part)) return <em key={k}>{part.slice(1, -1)}</em>;
        if (/^~[^~]+~$/.test(part)) return <s key={k}>{part.slice(1, -1)}</s>;
        return <Fragment key={k}>{part}</Fragment>;
      })}
    </Fragment>
  ));
}

/**
 * The campaign builder: write the message (with customer and company fields),
 * add a photo, video or PDF, choose who gets it and when, and see the exact
 * message a real customer from the audience will receive.
 */
export function CampaignBuilder({
  templates,
  numbers,
  tags,
  people,
  fields,
  limits,
  company,
  openMinutes,
  companyDay = { from: "09:00", to: "20:00" },
  preset: initialPreset = null,
  draft = null,
  myNumberId = null,
}: {
  templates: Template[];
  numbers: { id: string; label: string; status: string; type: string }[];
  tags: string[];
  people: { id: string; name: string }[];
  fields: { key: string; label: string }[];
  limits: { batchSize: number; intervalMin: number; intervalMax: number; dailyCap: number };
  company: string;
  /** Minutes the company is open on each weekday (sun…sat), for the time estimate. */
  openMinutes: number[];
  /** The company's usual opening time, to start the sending hours from. */
  companyDay?: { from: string; to: string };
  /** Customers chosen on the customers page (picked ones, or everyone in a filter). */
  preset?: { contactIds?: string[]; contactQuery?: string } | null;
  /** A saved draft to edit. */
  draft?: Draft | null;
  /** The manager's own number: the fallback when sending from employees' numbers. */
  myNumberId?: string | null;
}) {
  const t = useTranslations("campaigns");
  const b = useTranslations("campaigns.builder");
  const v = useTranslations("variables");
  const router = useRouter();
  const day = useDates();
  const [name, setName] = useState(draft?.name ?? "");
  const [templateId, setTemplateId] = useState(draft?.templateId ?? "");
  const [lang, setLang] = useState<"ar" | "en">("ar");
  const [bodyAr, setBodyAr] = useState(draft?.bodyAr ?? "");
  const [bodyEn, setBodyEn] = useState(draft?.bodyEn ?? "");
  const [media, setMedia] = useState<Media | null>(draft?.media ? { file: null, url: `/api/campaigns/${draft.id}/attachment`, mime: draft.media.mime, name: draft.media.name, saved: true } : null);
  const [dragging, setDragging] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>(draft?.audience.tags ?? []);
  const [owner, setOwner] = useState(draft?.audience.ownerUserId ?? "");
  const [activeDays, setActiveDays] = useState(draft?.audience.activeDays ? String(draft.audience.activeDays) : "");
  const [numberId, setNumber] = useState((draft?.numberId && numbers.some((n) => n.id === draft.numberId) ? draft.numberId : null) ?? "");
  const [sendFrom, setSendFrom] = useState<"number" | "owner">(draft?.sendFrom ?? "number");
  // Owner mode: which employees' numbers carry it (all ticked = any of them).
  const staffNumbers = numbers.filter((n) => n.type !== "promotion");
  const [carry, setCarry] = useState<string[]>(draft?.ownerNumbers?.length ? draft.ownerNumbers : staffNumbers.map((n) => n.id));
  const [ownerOnly, setOwnerOnly] = useState(draft?.ownerOnly ?? false);
  const sc = draft?.schedule;
  const [mode, setMode] = useState<"now" | "scheduled" | "drip">(sc?.mode ?? "drip");
  const [startAt, setStartAt] = useState(draft && sc?.mode !== "now" ? localInput(draft.startAt) : "");
  const [endAt, setEndAt] = useState(localInput(sc?.endAt));
  // Sending days start as the company's open days; untick a day (e.g. Friday) and nothing goes out that day.
  const companyHours = false;
  const [days, setDaysOfWeek] = useState<string[]>(() => sc?.days?.length ? sc.days : ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].filter((_, i) => openMinutes[i] > 0));
  const [from, setFrom] = useState(sc?.from ?? companyDay.from);
  const [to, setTo] = useState(sc?.to ?? companyDay.to);
  const [batchSize, setBatchSize] = useState(sc?.batchSize ?? limits.batchSize);
  const [waitMin, setWaitMin] = useState(sc?.waitMin ?? limits.intervalMin);
  const [waitMax, setWaitMax] = useState(sc?.waitMax ?? limits.intervalMax);
  const [gapMin, setGapMin] = useState(sc?.gapMin ?? 20);
  const [gapMax, setGapMax] = useState(sc?.gapMax ?? 60);
  const [dailyCap, setDailyCap] = useState(sc?.dailyCap ?? limits.dailyCap);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const body = lang === "ar" ? bodyAr : bodyEn;
  const setBody = lang === "ar" ? setBodyAr : setBodyEn;
  // A campaign starts with nobody in it (owner, 2027-01-01): customers are picked on the customers page.
  const [preset, setPreset] = useState<{ contactIds?: string[]; contactQuery?: string } | null>(() => {
    if (initialPreset) return initialPreset;
    const a = draft?.audience;
    if (a && (a.contactIds || a.contactQuery !== undefined)) return { contactIds: a.contactIds, contactQuery: a.contactQuery };
    return a && (a.tags?.length || a.ownerUserId || a.activeDays) ? null : { contactIds: [] };
  });
  const [confirming, setConfirming] = useState<Awaited<ReturnType<typeof launchSummaryAction>> | null>(null);
  // Customers added to a saved draft from the customers page stay in it.
  const extraIds = draft?.audience.extraIds;
  const extraQueries = draft?.audience.extraQueries;
  // "Nobody yet": an empty draft that customers are added to from the customers page.
  const emptyAudience = !!preset && Array.isArray(preset.contactIds) && preset.contactIds.length === 0 && preset.contactQuery === undefined;
  const [testPhone, setTestPhone] = useState<string | null>(null);
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const audience = useMemo(
    () => ({ ...(preset ? { ...preset } : { tags: picked, ownerUserId: owner || null, activeDays: activeDays ? Number(activeDays) : null }), ...(extraIds?.length ? { extraIds } : {}), ...(extraQueries?.length ? { extraQueries } : {}) }),
    [preset, picked, owner, activeDays, extraIds, extraQueries],
  );

  // The preview and the count follow every change, a moment after typing stops.
  useEffect(() => {
    const id = setTimeout(() => {
      previewMessageAction({ audience, bodyAr, bodyEn }).then(setPreview).catch(() => undefined);
    }, 350);
    return () => clearTimeout(id);
  }, [audience, bodyAr, bodyEn]);

  useEffect(() => () => { if (media?.file) URL.revokeObjectURL(media.url); }, [media]);

  const insert = (token: string) => {
    const el = box.current;
    const at = el ? el.selectionStart : body.length;
    const end = el ? el.selectionEnd : body.length;
    setBody(body.slice(0, at) + token + body.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };
  const wrap = (mark: string) => {
    const el = box.current;
    if (!el) return;
    const at = el.selectionStart, end = el.selectionEnd;
    const inner = body.slice(at, end) || b("styleSample");
    setBody(body.slice(0, at) + mark + inner + mark + body.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(at + 1, at + 1 + inner.length);
    });
  };

  const pickFile = (file: File | undefined) => {
    setMediaError(null);
    if (!file) return;
    if (!ACCEPT.split(",").includes(file.type)) return setMediaError(b("mediaType"));
    const max = LIMIT_MB[kindOf(file.type)];
    if (file.size > max * 1024 * 1024) return setMediaError(b("mediaSize", { n: max }));
    setMedia({ file, url: URL.createObjectURL(file), mime: file.type, name: file.name });
  };

  const applyTemplate = (id: string) => {
    setTemplateId(id);
    const tpl = templates.find((x) => x.id === id);
    if (!tpl) return;
    if ((bodyAr || bodyEn) && !confirm(b("replaceText"))) return;
    setBodyAr(tpl.bodyAr);
    setBodyEn(tpl.bodyEn);
    setMedia(tpl.attachmentMime ? { file: null, url: `/api/templates/${tpl.id}/attachment`, mime: tpl.attachmentMime, name: tpl.attachmentName ?? "" , templateId: tpl.id } : null);
  };

  const sendTest = () => {
    setTestMsg(null);
    if (!testPhone) return setTestMsg({ ok: false, text: b("testNeedPhone") });
    if (!bodyAr.trim() && !bodyEn.trim() && !media) return setTestMsg({ ok: false, text: b("needMessage") });
    const f = new FormData();
    f.set("data", JSON.stringify({ numberId, phone: testPhone, audience, bodyAr, bodyEn, lang, templateId: templateId || null, keepTemplateMedia: !!media && !media.file && media.templateId === templateId, draftId: draft?.id ?? null, keepMedia: !!media?.saved }));
    if (media?.file) f.set("media", media.file);
    start(async () => {
      const r = await testSendAction(f);
      setTestMsg(r.ok ? { ok: true, text: b("testSent", { phone: `+${r.phone}` }) } : { ok: false, text: r.error.includes("not linked") ? b("testNotLinked") : r.error === "invalid phone" ? b("testNeedPhone") : /not on whatsapp/i.test(r.error) ? b("testNotOnWhatsapp") : b("testFailed", { reason: r.error }) });
    });
  };

  const owners = { sendFrom, ownerNumbers: sendFrom === "owner" && carry.length < staffNumbers.length ? carry : [], ownerOnly: sendFrom === "owner" && ownerOnly };
  /** "save": keep as a draft. "check": show the last confirmation. "launch": send. "pick": save, then choose customers on their page. */
  const submit = (what: "save" | "check" | "launch" | "pick") => {
    const draft_ = what === "save" || what === "pick";
    setError(null);
    const title = name.trim() || (what === "pick" ? b("untitled", { date: day.day(new Date()) }) : "");
    if (!title) return setError(b("needName"));
    if (!draft_ && !bodyAr.trim() && !bodyEn.trim() && !media) return setError(b("needMessage"));
    if (!draft_ && !numberId) return setError(t("err_number"));
    if (!draft_ && sendFrom === "owner" && staffNumbers.length && !carry.length) return setError(b("needCarry"));
    if (!draft_ && mode === "scheduled" && !startAt) return setError(b("needTime"));
    if (!companyHours && (!days.length || from >= to)) return setError(b("needHours"));
    if (endAt && new Date(endAt) <= (startAt ? new Date(startAt) : new Date())) return setError(b("endBeforeStart"));
    if (what === "check") {
      start(async () => {
        const r = await launchSummaryAction({ audience, ...owners }).catch(() => null);
        if (!r) setError(t("err_generic"));
        else if (!r.count) setError(t("err_empty"));
        else setConfirming(r);
      });
      return;
    }
    const f = new FormData();
    // A template's own file stays on the server: the campaign takes it from the template.
    const keepTemplateMedia = !!media && !media.file && media.templateId === templateId;
    f.set(
      "data",
      JSON.stringify({
        name: title,
        templateId: templateId || null,
        keepTemplateMedia,
        numberId: numberId || null,
        ...owners,
        expected: confirming?.count,
        audience,
        bodyAr,
        bodyEn,
        startAt: mode !== "now" && startAt ? new Date(startAt).toISOString() : null,
        schedule: {
          mode,
          endAt: endAt ? new Date(endAt).toISOString() : null,
          companyHours,
          days,
          from,
          to,
          batchSize,
          waitMin,
          waitMax: Math.max(waitMin, waitMax),
          gapMin,
          gapMax: Math.max(gapMin, gapMax),
          dailyCap,
        },
        draft: draft_,
      }),
    );
    if (media?.file) f.set("media", media.file);
    f.set("keepMedia", media?.saved ? "1" : "");
    start(async () => {
      const r = draft ? await updateDraftAction(draft.id, !draft_, f) : await createCampaignAction(f);
      setConfirming(null);
      if (r.ok && what === "pick") {
        startPicking({ id: r.id, name: title });
        router.push("/contacts");
      } else if (r.ok) router.replace("/campaigns");
      else
        setError(
          r.error.startsWith("the audience changed") ? b("audienceChanged", { n: r.error.split(": ")[1] }) :
          r.error === "no customers match" ? t("err_empty")
          : r.error.includes("linked number") ? t("err_number")
          : r.error.includes("end must be") ? b("endBeforeStart")
          : r.error === "media type" ? b("mediaType")
          : r.error.startsWith("media size") ? b("mediaSize", { n: r.error.split(" ")[2] })
          : t("err_generic"),
        );
    });
  };

  const count = preview?.count ?? null;
  const missing = [!count && "m_audience", !numberId && "m_number", !bodyAr.trim() && !bodyEn.trim() && !media && "m_message"].filter((x): x is "m_audience" => !!x);
  const late = from < "08:00" || to > "21:00";
  // Rough time to reach everyone: messages per open day, limited by the daily cap.
  const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const own = (to.split(":").map(Number).reduce((h, m) => h * 60 + m) - from.split(":").map(Number).reduce((h, m) => h * 60 + m));
  const openPerWeek = DAY_KEYS.map((d, i) => (companyHours ? openMinutes[i] : days.includes(d) ? Math.max(0, own) : 0));
  const openDays = openPerWeek.filter((m) => m > 0);
  const avgOpen = openDays.length ? openDays.reduce((a, m) => a + m, 0) / openDays.length : 0;
  const avgGap = (gapMin + Math.max(gapMin, gapMax)) / 2 / 60;
  const perDayByTime = mode === "drip"
    ? (avgOpen / ((waitMin + Math.max(waitMin, waitMax)) / 2 + batchSize * avgGap)) * batchSize
    : avgOpen / avgGap;
  const perDay = Math.max(1, Math.floor(Math.min(dailyCap, perDayByTime)));
  const daysNeeded = count ? Math.ceil(count / perDay) : 0;
  const calendarDays = !openDays.length ? 0 : daysNeeded <= openDays.length ? daysNeeded : Math.ceil(daysNeeded * (7 / openDays.length));
  const pickedNumber = numbers.find((n) => n.id === numberId);
  const shownText = lang === "ar" ? preview?.ar : preview?.en;
  // The line customers can stop with; it follows the language they really get.
  const stopLine = lang === "en" && bodyEn.trim() ? preview?.optOut?.en : preview?.optOut?.ar;
  const unknown = /\{\{[^}]+\}\}/.test(shownText ?? "");
  const kind = media ? kindOf(media.mime) : null;
  const time = new Intl.DateTimeFormat("ar-AE", { hour: "numeric", minute: "2-digit" }).format(new Date());

  // The everyday fields as buttons; every other customer or company field from one list.
  const baseChips = [
    { token: "{{contact.first_name}}", label: v("contact_first_name") },
    { token: "{{contact.name}}", label: v("contact_name") },
    { token: "{{contact.phone}}", label: v("contact_phone") },
  ];
  const companyChips = (["company_name", "company_phone", "company_website", "company_review_link"] as const).map((k) => ({ token: `{{${k.replace("_", ".")}}}`, label: v(k) }));
  const step = (n: number, title: string, children: ReactNode, help?: string) => (
    <section className="rounded-[14px] border border-line bg-surface p-5">
      <header className="mb-4 flex items-start gap-3">
        <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-brand-ink">{n}</span>
        <div>
          <h2 className="text-base font-bold">{title}</h2>
          {help && <p className="text-xs text-muted">{help}</p>}
        </div>
      </header>
      {children}
    </section>
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        {step(
          1,
          b("message"),
          <div className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                <span className="font-semibold">{t("name")}</span>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("namePlaceholder")} className={input} />
              </label>
              <label className="grid gap-1 text-sm">
                <span className="font-semibold">{b("fromTemplate")}</span>
                <select value={templateId} onChange={(e) => applyTemplate(e.target.value)} className={input}>
                  <option value="">{b("blank")}</option>
                  {templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
            </div>

            <div className="rounded-xl border border-line">
              <div role="tablist" aria-label={b("language")} className="flex items-center gap-1 border-b border-line-soft px-2 pt-2">
                {(["ar", "en"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={lang === k}
                    onClick={() => setLang(k)}
                    className={`rounded-t-lg px-3 py-1.5 text-sm ${lang === k ? "border-b-2 border-brand font-semibold text-brand" : "text-muted hover:text-foreground"}`}
                  >
                    {k === "ar" ? b("arabic") : b("english")}
                  </button>
                ))}
                <span className="ms-auto flex items-center gap-1 pb-1">
                  {([["*", "B", "bold"], ["_", "I", "italic"], ["~", "S", "strike"]] as const).map(([m, l, k]) => (
                    <button key={k} type="button" onClick={() => wrap(m)} title={b(k)} aria-label={b(k)} className={`h-7 w-7 rounded-md text-sm hover:bg-background ${k === "bold" ? "font-bold" : k === "italic" ? "italic" : "line-through"}`}>{l}</button>
                  ))}
                </span>
              </div>
              <textarea
                ref={box}
                rows={7}
                dir={lang === "en" ? "ltr" : "rtl"}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                aria-label={b("messageText")}
                placeholder={lang === "ar" ? b("placeholderAr") : b("placeholderEn")}
                className="block w-full resize-y bg-transparent px-3 py-2.5 text-sm leading-relaxed outline-none"
              />
              <div className="flex justify-between border-t border-line-soft px-3 py-1.5 text-xs text-subtle">
                <span>{lang === "en" ? b("englishHelp") : b("arabicHelp")}</span>
                <span dir="ltr">{body.length}</span>
              </div>
            </div>

            <div className="grid gap-2">
              <span className="text-sm font-semibold">{b("insertField")}</span>
              <div role="group" aria-label={b("insertField")} className="flex flex-wrap items-center gap-1.5">
                {baseChips.map((c) => (
                  <button key={c.token} type="button" title={c.token} onClick={() => insert(c.token)} className="h-8 rounded-full border border-line bg-background px-3 text-xs hover:border-brand hover:text-brand">
                    + {c.label}
                  </button>
                ))}
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) insert(e.target.value);
                  }}
                  aria-label={b("anyField")}
                  className="h-8 rounded-full border border-line bg-background px-3 text-xs hover:border-brand"
                >
                  <option value="">+ {b("anyField")}</option>
                  {fields.length > 0 && (
                    <optgroup label={b("customer")}>
                      {fields.map((f) => <option key={f.key} value={`{{field.${f.key}}}`}>{f.label}</option>)}
                    </optgroup>
                  )}
                  <optgroup label={b("company")}>
                    {companyChips.map((c) => <option key={c.token} value={c.token}>{c.label}</option>)}
                  </optgroup>
                </select>
              </div>
            </div>

            <div className="grid gap-1.5">
              <span className="text-sm font-semibold">{b("media")}</span>
              {media ? (
                <div className="flex items-center gap-3 rounded-xl border border-line p-2.5">
                  {kind === "image" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={media.url} alt="" className="h-16 w-16 rounded-lg object-cover" />
                  ) : kind === "video" ? (
                    <video src={media.url} muted className="h-16 w-16 rounded-lg bg-black object-cover" />
                  ) : (
                    <span className="flex h-16 w-16 items-center justify-center rounded-lg bg-red-50 text-xs font-bold text-red-700">PDF</span>
                  )}
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="truncate font-semibold" dir="auto">{media.name || b("templateFile")}</div>
                    <div className="text-xs text-muted">{b(`kind_${kind}`)}{media.file ? ` · ${media.file.size < 1024 * 1024 ? `${Math.max(1, Math.round(media.file.size / 1024))} KB` : `${(media.file.size / 1024 / 1024).toFixed(1)} MB`}` : ""}</div>
                  </div>
                  <button type="button" onClick={() => fileInput.current?.click()} className="h-9 rounded-[10px] border border-line px-3 text-sm font-semibold hover:bg-background">{b("replace")}</button>
                  <button type="button" onClick={() => setMedia(null)} aria-label={b("removeMedia")} className="flex h-9 w-9 items-center justify-center rounded-[10px] text-subtle hover:bg-red-50 hover:text-red-700"><Icon name="close" size={16} /></button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setDragging(false); pickFile(e.dataTransfer.files[0]); }}
                  className={`flex flex-col items-center gap-1 rounded-xl border-2 border-dashed px-4 py-6 text-sm transition-colors ${dragging ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:border-brand hover:text-brand"}`}
                >
                  <Icon name="clip" size={20} />
                  <span className="font-semibold">{b("addMedia")}</span>
                  <span className="text-xs">{b("mediaHelp")}</span>
                </button>
              )}
              <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
              {mediaError && <span role="alert" className="text-xs text-danger">{mediaError}</span>}
            </div>
          </div>,
        )}

        {step(
          2,
          t("audience"),
          <>
          <div role="radiogroup" aria-label={t("audience")} className="mb-4 flex flex-wrap gap-2 text-sm">
            <label className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 ${preset ? "border-brand bg-brand-soft" : "border-line"}`}>
              <input type="radio" checked={!!preset} onChange={() => setPreset(initialPreset ?? { contactIds: [] })} />
              {b("audienceLater")}
            </label>
            <label className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 ${!preset ? "border-brand bg-brand-soft" : "border-line"}`}>
              <input type="radio" checked={!preset} onChange={() => setPreset(null)} />
              {b("audienceChoose")}
            </label>
          </div>
          {emptyAudience ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-background px-3 py-3 text-sm">
              <span className="text-2xl font-bold text-brand">{count ?? "…"}</span>
              <span className="min-w-48 flex-1 text-gray-700">{(extraIds?.length ?? 0) + (extraQueries?.length ?? 0) > 0 ? b("audienceLaterSome", { n: count ?? 0 }) : b("audienceLaterHelp")}</span>
              <button type="button" disabled={pending} onClick={() => submit("pick")} className="flex h-10 items-center gap-2 rounded-[10px] bg-brand px-4 font-semibold text-brand-ink disabled:opacity-60">
                <Icon name="contacts" size={16} />
                {b("pickCustomers")}
              </button>
            </div>
          ) : preset ? (
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand/40 bg-brand-soft px-3 py-3 text-sm">
                <span className="text-2xl font-bold text-brand">{count ?? "…"}</span>
                <span className="flex-1">{preset.contactIds ? b("presetPicked") : b("presetFilter")}</span>
                <button type="button" disabled={pending} onClick={() => submit("pick")} className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold hover:border-brand">{b("pickMore")}</button>
              </div>
              <p className="text-xs text-muted">{t("dndNote")}</p>
            </div>
          ) : (
          <div className="grid gap-4">
            {tags.length > 0 && (
              <div className="grid gap-1.5 text-sm">
                <span className="text-xs text-muted">{t("tagsHelp")}</span>
                <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                  {tags.map((x) => {
                    const on = picked.includes(x);
                    return (
                      <button key={x} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((y) => y !== x) : [...picked, x])} className={`rounded-full border px-3 py-1 text-xs ${on ? "border-brand bg-brand text-brand-ink" : "border-line hover:border-brand"}`}>
                        {x}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                <span>{t("owner")}</span>
                <select value={owner} onChange={(e) => setOwner(e.target.value)} className={input}>
                  <option value="">{t("anyone")}</option>
                  <option value="none">{t("noOwner")}</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                <span>{t("active")}</span>
                <select value={activeDays} onChange={(e) => setActiveDays(e.target.value)} className={input}>
                  <option value="">{t("anytime")}</option>
                  {[30, 90, 180, 365].map((d) => <option key={d} value={d}>{t("lastDays", { n: d })}</option>)}
                </select>
              </label>
            </div>
            <p role="status" className="flex flex-wrap items-baseline gap-2 rounded-xl bg-background px-3 py-2.5 text-sm">
              <span className="text-2xl font-bold text-brand">{count ?? "…"}</span>
              <span>{b("customersWillGet")}</span>
              <span className="text-xs text-muted">{t("dndNote")}</span>
            </p>
          </div>
          )}
          </>,
        )}

        {step(
          3,
          b("sending"),
          <div className="grid gap-5">
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-semibold">{b("sendFrom")}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["number", "owner"] as const).map((k) => (
                  <label key={k} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm ${sendFrom === k ? "border-brand bg-brand-soft/40" : "border-line"}`}>
                    <input
                      type="radio"
                      name="sendFrom"
                      checked={sendFrom === k}
                      onChange={() => {
                        setSendFrom(k);
                        if (k === "owner" && myNumberId && numbers.some((n) => n.id === myNumberId)) setNumber(myNumberId);
                      }}
                      className="mt-1"
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className="font-semibold">{b(`from_${k}`)}</span>
                      <span className="text-xs text-muted">{b(`from_${k}_help`)}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {sendFrom === "owner" && (
              <fieldset className="grid gap-2 rounded-xl border border-line p-3">
                <legend className="px-1 text-sm font-semibold">{b("carryTitle")}</legend>
                <p className="text-xs text-muted">{b("carryHelp")}</p>
                <div className="flex flex-wrap gap-2">
                  {staffNumbers.map((n) => {
                    const on = carry.includes(n.id);
                    return (
                      <label key={n.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${on ? "border-brand bg-brand-soft/40" : "border-line"}`}>
                        <input type="checkbox" checked={on} onChange={() => setCarry(on ? carry.filter((x) => x !== n.id) : [...carry, n.id])} />
                        {n.label}
                        {n.status !== "connected" && <span className="text-xs text-amber-800">({t("notConnected")})</span>}
                      </label>
                    );
                  })}
                </div>
                <div className="flex gap-3 text-xs">
                  <button type="button" onClick={() => setCarry(staffNumbers.map((n) => n.id))} className="text-brand underline">{b("carryAll")}</button>
                  <button type="button" onClick={() => setCarry([])} className="text-muted underline">{b("carryNone")}</button>
                </div>
                <label className="mt-1 flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={ownerOnly} onChange={(e) => setOwnerOnly(e.target.checked)} className="mt-1" />
                  <span>
                    <span className="font-medium">{b("ownerOnly")}</span>
                    <span className="block text-xs text-muted">{b("ownerOnlyHelp")}</span>
                  </span>
                </label>
              </fieldset>
            )}
            <label className="grid gap-1 text-sm sm:max-w-sm">
              <span className="font-semibold">{sendFrom === "owner" ? b("fallbackNumber") : b("sendFromNumber")}</span>
              <select value={numberId} onChange={(e) => setNumber(e.target.value)} className={input}>
                <option value="">{b("chooseNumber")}</option>
                {numbers.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label} · {b(`type_${x.type as "sales"}`)}{x.status !== "connected" ? ` (${t("notConnected")})` : ""}
                  </option>
                ))}
              </select>
              {sendFrom === "owner" ? (
                <span className="text-xs text-muted">{b("fallbackHelp")}</span>
              ) : (
                pickedNumber?.type === "customer_service" ? <span role="alert" className="rounded-lg bg-red-50 px-2.5 py-2 text-xs font-semibold text-red-800">{b("supportNumber", { name: pickedNumber.label })}</span> : pickedNumber && pickedNumber.type !== "promotion" && <span className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">{b("notPromotion")}</span>
              )}
              {sendFrom === "owner" && <span className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">{b("ownerRisk")}</span>}
            </label>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-semibold">{b("howToSend")}</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {(["now", "scheduled", "drip"] as const).map((k) => (
                  <label key={k} className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-sm ${mode === k ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-line hover:border-brand"}`}>
                    <span className="flex items-center gap-2 font-semibold">
                      <input type="radio" name="mode" checked={mode === k} onChange={() => setMode(k)} />
                      {b(`mode_${k}`)}
                    </span>
                    <span className="text-xs text-muted">{b(`mode_${k}_help`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              {mode !== "now" && (
                <label className="grid gap-1 text-sm">
                  <span className="font-semibold">{mode === "scheduled" ? b("startAt") : b("startAtOptional")}</span>
                  <DateInput time value={startAt} onChange={setStartAt} className={input} />
                  <span className="text-xs text-muted">{b("h_start")}</span>
                </label>
              )}
              <label className="grid gap-1 text-sm">
                <span className="font-semibold">{b("endAt")}</span>
                <DateInput time value={endAt} onChange={setEndAt} className={input} />
                <span className="text-xs text-muted">{b("endAtHelp")}</span>
              </label>
            </div>

            {mode === "drip" ? (
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-sm">
                  <span className="font-semibold">{b("batchSize")}</span>
                  <input type="number" min={1} max={200} value={batchSize} onChange={(e) => setBatchSize(Number(e.target.value))} className={input} />
                  <span className="text-xs text-muted">{b("h_batch")}</span>
                </label>
                <label className="grid gap-1 text-sm sm:col-span-2">
                  <span className="font-semibold">{b("waitBetween")}</span>
                  <span className="flex items-center gap-2">
                    <input type="number" min={1} max={1440} value={waitMin} onChange={(e) => setWaitMin(Number(e.target.value))} aria-label={b("from")} className={input} />
                    <span className="text-muted">–</span>
                    <input type="number" min={1} max={1440} value={waitMax} onChange={(e) => setWaitMax(Number(e.target.value))} aria-label={b("to")} className={input} />
                    <span className="shrink-0 text-sm text-muted">{b("minutes")}</span>
                  </span>
                  <span className="text-xs text-muted">{b("h_wait")}</span>
                </label>
              </div>
            ) : null}

            <section aria-label={b("whenAllowed")} className="rounded-xl border border-line">
              <h3 className="border-b border-line-soft px-3 py-2.5 text-sm font-semibold">{b("whenAllowed")}</h3>
              <div className="grid gap-4 p-3">
                <p className="text-xs text-muted">{b("daysHelp")}</p>
                {!companyHours && (
                  <>
                    <div role="group" aria-label={b("days")} className="flex flex-wrap gap-1.5">
                      {DAY_KEYS.map((d) => {
                        const on = days.includes(d);
                        return (
                          <button key={d} type="button" aria-pressed={on} onClick={() => setDaysOfWeek(on ? days.filter((x) => x !== d) : [...days, d])} className={`h-9 min-w-14 rounded-lg border px-2 text-sm ${on ? "border-brand bg-brand text-brand-ink" : "border-line hover:border-brand"}`}>
                            {b(`day_${d}`)}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span>{b("between")}</span>
                      <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={b("from")} className="h-10 w-32 rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand" />
                      <span>{b("and")}</span>
                      <input type="time" value={to} onChange={(e) => setTo(e.target.value)} aria-label={b("to")} className="h-10 w-32 rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand" />
                    </div>
                    {late && <p role="status" className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">{b("lateHours")}</p>}
                    <p className="text-xs text-muted">{b("h_hours")}</p>
                  </>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm">
                    <span className="font-semibold">{b("dailyCap")}</span>
                    <input type="number" min={1} max={5000} value={dailyCap} onChange={(e) => setDailyCap(Number(e.target.value))} className={input} />
                    <span className="text-xs text-muted">{b("h_cap")}</span>
                  </label>
                  <label className="grid gap-1 text-sm">
                    <span className="font-semibold">{b("gap")}</span>
                    <span className="flex items-center gap-2">
                      <input type="number" min={10} max={600} value={gapMin} onChange={(e) => setGapMin(Number(e.target.value))} aria-label={b("from")} className={input} />
                      <span className="text-muted">–</span>
                      <input type="number" min={10} max={600} value={gapMax} onChange={(e) => setGapMax(Number(e.target.value))} aria-label={b("to")} className={input} />
                      <span className="shrink-0 text-sm text-muted">{b("seconds")}</span>
                    </span>
                    <span className="text-xs text-muted">{b("h_gap")}</span>
                  </label>
                </div>
              </div>
            </section>

            {mode === "drip" && (
              <p className="rounded-xl bg-sky-50 px-3 py-2.5 text-xs text-sky-900">
                {b("h_example", { batch: batchSize, gapMin, gapMax, waitMin, waitMax: Math.max(waitMin, waitMax), perHour: Math.round((60 / ((batchSize * (gapMin + gapMax)) / 2 / 60 + (waitMin + Math.max(waitMin, waitMax)) / 2)) * batchSize) })}
                <br />
                {b("h_safe")}
              </p>
            )}

            {!!count && (
              <div className="rounded-xl bg-background px-3 py-2.5 text-sm">
                <p className="font-semibold">{b("estimate", { perDay, days: calendarDays })}</p>
                {endAt && startAt !== undefined && (() => {
                  const start = mode !== "now" && startAt ? new Date(startAt) : new Date();
                  const span = (new Date(endAt).getTime() - start.getTime()) / 864e5;
                  return span > 0 && span < calendarDays ? <p className="mt-1 text-xs text-amber-800">{b("endCuts")}</p> : null;
                })()}
              </div>
            )}
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{t("risk")}</p>
          </div>,
        )}

        <div className="sticky bottom-0 z-10 max-md:bottom-16 -mx-1 flex flex-wrap items-center gap-3 rounded-[14px] border border-line bg-surface/95 px-4 py-3 backdrop-blur">
          <button type="button" disabled={pending || missing.length > 0} onClick={() => submit("check")} className="flex h-10 items-center gap-2 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-60">
            <Icon name="send" size={16} />
            {count ? b("launch", { n: count }) : b("launchPlain")}
          </button>
          <button type="button" disabled={pending} onClick={() => submit("save")} className="h-10 rounded-[10px] border border-line px-4 text-sm font-semibold hover:bg-background">{b("saveDraft")}</button>
          <Link href="/campaigns" className="text-sm text-muted">{t("back")}</Link>
          {missing.length > 0 && <span className="text-sm text-muted">{b("missing", { list: missing.map((m) => b(m)).join("، ") })}</span>}
          {error && <span role="alert" className="text-sm text-danger">{error}</span>}
        </div>
        {confirming && (
          <div role="dialog" aria-modal="true" aria-labelledby="launch-title" className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" onKeyDown={(e) => e.key === "Escape" && setConfirming(null)}>
            <div className="max-h-full w-full max-w-md overflow-y-auto rounded-[16px] bg-surface p-5 shadow-xl">
              <h2 id="launch-title" className="text-lg font-bold">{b("confirmTitle")}</h2>
              <p className="mt-1 text-sm text-muted">{b("confirmHelp")}</p>
              <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted">{b("c_count")}</dt><dd className="text-lg font-bold">{confirming.count}</dd>
                <dt className="text-muted">{b("c_number")}</dt>
                <dd className="font-semibold">{sendFrom === "owner" ? b("c_owners", { number: pickedNumber?.label ?? "" }) : pickedNumber?.label}{pickedNumber && ` (${b(`type_${pickedNumber.type as "sales"}`)})`}</dd>
                <dt className="text-muted">{b("c_start")}</dt><dd>{mode !== "now" && startAt && new Date(startAt) > new Date() ? day.at(new Date(startAt)) : b("c_now")}</dd>
                <dt className="text-muted">{b("c_hours")}</dt><dd>{DAY_KEYS.filter((d) => days.includes(d)).map((d) => b(`day_${d as "sun"}`)).join("، ")}<br /><bdi dir="ltr">{from} – {to}</bdi></dd>
                <dt className="text-muted">{b("dailyCapShort")}</dt><dd>{dailyCap}</dd>
                <dt className="text-muted">{b("c_optedOut")}</dt><dd>{confirming.optedOut}</dd>
                <dt className="text-muted">{b("c_noConsent")}</dt><dd>{confirming.noConsent}</dd>
                <dt className="text-muted">{b("c_neverWrote")}</dt><dd className={confirming.neverWrote ? "font-semibold text-amber-800" : ""}>{confirming.neverWrote}</dd>
              </dl>
              {pickedNumber?.type === "customer_service" && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">{b("supportNumber", { name: pickedNumber.label })}</p>}
              {late && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{b("lateHours")}</p>}
              {confirming.neverWrote > 0 && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{t("risk")}</p>}
              <div className="mt-5 flex flex-wrap gap-2">
                <button type="button" disabled={pending} onClick={() => submit("launch")} className="h-11 flex-1 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink disabled:opacity-60">{b("launch", { n: confirming.count })}</button>
                <button type="button" autoFocus disabled={pending} onClick={() => setConfirming(null)} className="h-11 rounded-[10px] border border-line px-4 text-sm font-semibold">{b("confirmBack")}</button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* The customer's phone: exactly what one real customer of this audience will receive. */}
      <aside aria-label={b("previewTitle")} className="lg:sticky lg:top-[4.5rem]">
        <div className="mx-auto w-[320px] overflow-hidden rounded-[34px] border-[10px] border-[#1F2937] bg-[#1F2937] shadow-xl">
          <div className="flex items-center gap-2.5 bg-[#075E54] px-3 py-2.5 text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-sm font-bold">{company.slice(0, 1)}</span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{company}</div>
              <div className="text-[11px] opacity-80">{b("online")}</div>
            </div>
          </div>
          <div className="min-h-[420px] bg-[#EFEAE2] p-3" dir={lang === "en" ? "ltr" : "rtl"}>
            {!shownText && !media ? (
              <p className="mt-32 text-center text-xs text-gray-500">{b("previewEmpty")}</p>
            ) : (
              <div className="max-w-[88%] overflow-hidden rounded-lg rounded-ss-none bg-[#D9FDD3] p-1 text-[13.5px] leading-[1.45] text-[#111B21] shadow-[0_1px_0.5px_rgba(0,0,0,.13)]">
                {media && kind === "image" && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={media.url} alt="" className="mb-1 max-h-64 w-full rounded-md object-cover" />
                )}
                {media && kind === "video" && <video src={media.url} controls muted className="mb-1 max-h-64 w-full rounded-md bg-black" />}
                {media && kind === "document" && (
                  <div className="mb-1 flex items-center gap-2 rounded-md bg-black/5 p-2.5">
                    <span className="flex h-9 w-8 items-center justify-center rounded bg-red-600 text-[10px] font-bold text-white">PDF</span>
                    <span className="truncate text-xs" dir="auto">{media.name}</span>
                  </div>
                )}
                {shownText && <div className="whitespace-pre-wrap break-words px-1.5 pt-0.5" dir="auto">{waText(shownText)}</div>}
                {stopLine && <div className={`whitespace-pre-wrap break-words px-1.5 ${shownText ? "pt-4" : "pt-0.5"}`} dir="auto">{stopLine}</div>}
                <div className="px-1.5 pb-0.5 text-end text-[10.5px] text-[#667781]" dir="ltr">{time} ✓✓</div>
              </div>
            )}
          </div>
        </div>
        <div className="mx-auto mt-3 w-[320px] space-y-1.5 text-xs text-muted">
          {preview && (
            <p>
              {preview.sample.real ? b("previewFor", { name: preview.sample.name ?? `+${preview.sample.phone}` }) : b("previewSample")}
            </p>
          )}
          {lang === "en" && !bodyEn && bodyAr && <p>{b("enFallback")}</p>}
          {unknown && <p className="text-danger">{b("unknownVar")}</p>}
          {preview && (stopLine ? <p>{b("optOutAuto")} <Link href="/settings?tab=campaigns" className="text-brand underline">{b("optOutChange")}</Link></p> : <p className="text-danger">{b("optOutNone")} <Link href="/settings?tab=campaigns" className="underline">{b("optOutChange")}</Link></p>)}
        </div>
        <div className="mx-auto mt-4 grid w-[320px] grid-cols-[minmax(0,1fr)] gap-2 rounded-[14px] border border-line bg-surface p-3">
          <span className="text-sm font-semibold">{b("testTitle")}</span>
          <span className="text-xs text-muted">{b("testHelp")}</span>
          <PhoneInput name="testPhone" label={b("testPhone")} onValue={setTestPhone} />
          <button type="button" disabled={pending || !numberId} onClick={sendTest} className="flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-brand text-sm font-semibold text-brand hover:bg-brand-soft disabled:opacity-60">
            <Icon name="send" size={14} />
            {b("testSend")}
          </button>
          {testMsg && <span role="status" className={`text-xs ${testMsg.ok ? "text-emerald-700" : "text-danger"}`}>{testMsg.text}</span>}
        </div>
      </aside>
    </div>
  );
}
