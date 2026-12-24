"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { createCampaignAction, previewAction } from "./actions";

const input = "h-10 w-full rounded-[10px] border border-line bg-surface px-3 text-sm outline-none focus:border-brand";

/** New campaign: message, sending number, who receives it, when. */
export function NewCampaign({ templates, numbers, tags, people }: { templates: { id: string; name: string }[]; numbers: { id: string; label: string; status: string }[]; tags: string[]; people: { id: string; name: string }[] }) {
  const t = useTranslations("campaigns");
  const router = useRouter();
  const [name, setName] = useState("");
  const [templateId, setTemplate] = useState(templates[0]?.id ?? "");
  const [numberId, setNumber] = useState(numbers[0]?.id ?? "");
  const [picked, setPicked] = useState<string[]>([]);
  const [owner, setOwner] = useState("");
  const [days, setDays] = useState("");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [startAt, setStartAt] = useState("");
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const audience = () => ({ tags: picked, ownerUserId: owner || null, activeDays: days ? Number(days) : null });
  const refresh = (patch: () => void) => {
    patch();
    setCount(null);
    setError(null);
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await createCampaignAction({ name, templateId, numberId, audience: audience(), startAt: when === "later" && startAt ? new Date(startAt).toISOString() : null });
          if (r.ok) router.replace("/campaigns");
          else setError(r.error === "no customers match" ? t("err_empty") : r.error.includes("promotion") ? t("err_number") : t("err_generic"));
        });
      }}
      className="grid gap-4 rounded-[14px] border border-line bg-surface p-5"
    >
      <h2 className="text-lg font-semibold">{t("new")}</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="grid gap-1 text-sm">
          <span className="font-semibold">{t("name")}</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder={t("namePlaceholder")} className={input} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-semibold">{t("template")}</span>
          <select required value={templateId} onChange={(e) => setTemplate(e.target.value)} className={input}>
            {templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-semibold">{t("number")}</span>
          <select required value={numberId} onChange={(e) => setNumber(e.target.value)} className={input}>
            {numbers.map((x) => <option key={x.id} value={x.id}>{x.label}{x.status !== "connected" ? ` (${t("notConnected")})` : ""}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="grid gap-3 rounded-xl border border-line-soft p-3">
        <legend className="px-1 text-sm font-semibold">{t("audience")}</legend>
        {tags.length > 0 && (
          <div className="grid gap-1.5 text-sm">
            <span className="text-xs text-muted">{t("tagsHelp")}</span>
            <div className="flex max-h-32 flex-wrap gap-x-4 gap-y-1.5 overflow-y-auto">
              {tags.map((x) => (
                <label key={x} className="flex items-center gap-1.5">
                  <input type="checkbox" checked={picked.includes(x)} onChange={(e) => refresh(() => setPicked(e.target.checked ? [...picked, x] : picked.filter((y) => y !== x)))} />
                  {x}
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            <span>{t("owner")}</span>
            <select value={owner} onChange={(e) => refresh(() => setOwner(e.target.value))} className={input}>
              <option value="">{t("anyone")}</option>
              <option value="none">{t("noOwner")}</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>{t("active")}</span>
            <select value={days} onChange={(e) => refresh(() => setDays(e.target.value))} className={input}>
              <option value="">{t("anytime")}</option>
              {[30, 90, 180, 365].map((d) => <option key={d} value={d}>{t("lastDays", { n: d })}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button type="button" onClick={() => start(async () => setCount(await previewAction(audience())))} className="h-9 rounded-[10px] border border-line px-3 font-semibold">{t("preview")}</button>
          {count !== null && <span role="status">{t("matches", { n: count })}</span>}
          <span className="text-xs text-muted">{t("dndNote")}</span>
        </div>
      </fieldset>
      <fieldset className="flex flex-wrap items-center gap-4 text-sm">
        <legend className="sr-only">{t("when")}</legend>
        <label className="flex items-center gap-1.5"><input type="radio" checked={when === "now"} onChange={() => setWhen("now")} />{t("startNow")}</label>
        <label className="flex items-center gap-1.5"><input type="radio" checked={when === "later"} onChange={() => setWhen("later")} />{t("startLater")}</label>
        {when === "later" && <input type="datetime-local" required value={startAt} onChange={(e) => setStartAt(e.target.value)} aria-label={t("startLater")} className={`${input} w-auto`} />}
      </fieldset>
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{t("risk")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending || !templateId || !numberId} className="h-10 rounded-[10px] bg-brand px-5 text-sm font-semibold text-brand-ink disabled:opacity-60">{t("create")}</button>
        <Link href="/campaigns" className="text-sm text-muted">{t("back")}</Link>
        {error && <span role="alert" className="text-sm text-danger">{error}</span>}
      </div>
    </form>
  );
}
