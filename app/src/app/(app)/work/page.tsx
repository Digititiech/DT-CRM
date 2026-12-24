import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { actorOf } from "@/lib/auth";
import { requireFeature } from "@/lib/guard";
import { board, listTypes, userNames } from "@/lib/work/service";
import { fieldText } from "@/components/fields/field-inputs";
import { Board, type Card } from "./board";

export default async function Work({ searchParams }: { searchParams: Promise<{ type?: string; mine?: string }> }) {
  const sp = await searchParams;
  const user = (await requireFeature("work"));
  const a = actorOf(user);
  const t = await getTranslations("work");
  const locale = await getLocale();
  const types = await listTypes(a);
  const typeKey = sp.type && types.some((x) => x.key === sp.type) ? sp.type : types[0]?.key;
  const mine = sp.mine === "1";
  if (!typeKey) return <div className="p-8 text-muted">{t("noItems")}</div>;
  const [{ type, items }, users] = await Promise.all([board(a, typeKey, { mine }), userNames(a)]);
  const name = new Map(users.map((u) => [u.id, u.name]));
  const keyField = type.fields.find((f) => f.key === "profession" || f.key === "complaint_type" || f.key === "amount_transferred");
  const cards: Card[] = items.map((i) => ({
    id: i.id,
    ref: i.ref,
    stage: i.stage,
    title: i.title ?? i.contactName ?? `+${i.contactPhone}`,
    subtitle: fieldText(keyField, (i.data as Record<string, unknown>)[keyField?.key ?? ""], locale),
    assignee: i.assigneeUserId ? (name.get(i.assigneeUserId) ?? "") : "",
  }));
  const label = (ar: string, en: string) => (locale === "en" ? en : ar);
  return (
    <div className="flex h-screen flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-6 py-3">
        <h1 className="me-4 text-lg font-semibold">{t("title")}</h1>
        {types.map((ty) => (
          <Link
            key={ty.key}
            href={`/work?type=${ty.key}${mine ? "&mine=1" : ""}`}
            className={`rounded-md px-3 py-1.5 text-sm ${ty.key === typeKey ? "bg-brand text-brand-ink" : "hover:bg-background"}`}
          >
            {label(ty.nameAr, ty.nameEn)}
          </Link>
        ))}
        <Link href={`/work?type=${typeKey}${mine ? "" : "&mine=1"}`} className="ms-auto text-sm text-brand">
          {mine ? t("all") : t("mine")}
        </Link>
      </header>
      <p className="px-6 pt-3 text-xs text-muted">{t("drag")}</p>
      <Board stages={type.stages.map((st) => ({ key: st.key, name: label(st.nameAr, st.nameEn) }))} cards={cards} />
    </div>
  );
}
