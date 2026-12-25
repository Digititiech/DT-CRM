"use client";
import { useTranslations } from "next-intl";
import { ActionForm, inputCls } from "@/components/action-form";
import { PhoneInput } from "@/components/phone-input";
import { createContactAction } from "./actions";

/** Nothing matched the search: add that customer right here, with what was typed. */
export function AddFromSearch({ q }: { q: string }) {
  const t = useTranslations("contacts");
  const digits = q.replace(/\D/g, "");
  const isPhone = digits.length >= 6;
  return (
    <div className="mx-auto grid max-w-sm gap-3 text-start">
      <p className="text-center">{t("notFound", { q })}</p>
      <ActionForm action={createContactAction} key={q} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-xl border border-line bg-surface p-4">
        <span className="text-sm font-semibold text-foreground">{t("addFromSearch")}</span>
        <PhoneInput name="phone" required label={t("phone")} defaultValue={isPhone ? digits : undefined} />
        <input name="name" defaultValue={isPhone ? "" : q} placeholder={t("name")} aria-label={t("name")} className={inputCls} />
        <button className="h-10 rounded-[10px] bg-brand text-sm font-semibold text-brand-ink">{t("create")}</button>
      </ActionForm>
    </div>
  );
}
