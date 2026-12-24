import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { assertExtra } from "@/lib/guard";
import { ImportForm } from "./import-form";

/** Import customers from the CSV template. */
export default async function ImportContacts() {
  await assertExtra("contacts", "import");
  const t = await getTranslations("contacts.import");
  return (
    <div className="flex max-w-3xl flex-col gap-5 px-4 py-6 md:px-8">
      <Link href="/contacts" className="text-sm text-muted">← {t("back")}</Link>
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <ol className="grid gap-4 rounded-[14px] border border-line bg-surface p-5 text-sm">
        <li>
          <span className="font-semibold">1. {t("step1")}</span>
          <p className="text-muted">{t("step1Help")}</p>
          <a href="/api/contacts/import-template" className="mt-2 inline-flex h-9 items-center rounded-[10px] border border-line px-3 font-semibold">{t("download")}</a>
        </li>
        <li>
          <span className="font-semibold">2. {t("step2")}</span>
          <p className="text-muted">{t("step2Help")}</p>
        </li>
        <li>
          <span className="font-semibold">3. {t("step3")}</span>
          <ImportForm />
        </li>
      </ol>
    </div>
  );
}
