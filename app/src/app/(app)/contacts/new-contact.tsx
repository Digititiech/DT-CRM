"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@/components/icons";
import { ActionForm, inputCls } from "@/components/action-form";
import { createContactAction } from "./actions";
import { PhoneInput } from "@/components/phone-input";

/** "New customer" button opening a small form (phone + name). */
export function NewContact() {
  const t = useTranslations("contacts");
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex h-10 items-center gap-1.5 rounded-[10px] bg-brand px-4 text-sm font-semibold text-brand-ink">
        <Icon name="plus" size={16} />
        {t("new")}
      </button>
      {open && (
        <div className="absolute end-0 top-12 z-20 w-72 rounded-xl max-sm:fixed max-sm:inset-x-3 max-sm:top-32 max-sm:z-40 max-sm:w-auto border border-line bg-surface p-4 shadow-lg">
          <ActionForm action={createContactAction} className="grid gap-2">
            <label className="grid gap-1 text-sm">
              <span>{t("phone")}</span>
              <PhoneInput name="phone" required label={t("phone")} />
            </label>
            <label className="grid gap-1 text-sm">
              <span>{t("name")}</span>
              <input name="name" className={inputCls} />
            </label>
            <button className="h-10 rounded-[10px] bg-brand font-semibold text-brand-ink">{t("create")}</button>
          </ActionForm>
        </div>
      )}
    </div>
  );
}
