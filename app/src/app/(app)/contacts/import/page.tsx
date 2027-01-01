import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { assertExtra } from "@/lib/guard";
import { ImportForm } from "./import-form";

/** Import customers from an Excel or CSV file, the company's template or any other. */
export default async function ImportContacts() {
  await assertExtra("contacts", "import");
  const t = await getTranslations("contacts.import");
  return (
    <div className="flex max-w-3xl flex-col gap-5 px-4 py-6 md:px-8">
      <Link href="/contacts" className="text-sm text-muted">{t("back")}</Link>
      <div>
        <h1 className="text-[22px] font-bold">{t("title")}</h1>
        <p className="text-sm text-muted">{t("help")}</p>
      </div>
      <section className="rounded-[14px] border border-line bg-surface p-4 text-sm sm:p-5">
        <h2 className="font-semibold">{t("template")}</h2>
        <p className="text-muted">{t("templateHelp")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <a href="/api/contacts/import-template" className="inline-flex h-10 items-center rounded-[10px] border border-line px-4 font-semibold">{t("download")}</a>
          <a href="/api/contacts/import-template?format=csv" className="text-brand underline">CSV</a>
        </div>
      </section>
      <ImportForm />
    </div>
  );
}
