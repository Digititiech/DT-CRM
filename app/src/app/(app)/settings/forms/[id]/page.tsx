import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { actorOf, requireUser } from "@/lib/auth";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { getForm } from "@/lib/forms/service";
import { listTypes } from "@/lib/work/service";
import { CONTACT_FIELDS_KEY, type FieldDef } from "@/lib/work/defaults";
import { FormBuilder } from "./form-builder";

export default async function FormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const actor = actorOf(user);
  const locale = await getLocale();
  const form = id === "new" ? null : await getForm(actor, id);
  if (id !== "new" && !form) notFound();
  const [types, contactFields] = await Promise.all([
    listTypes(actor),
    withActor(actor, async (tx) => ((await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY)))[0]?.value ?? []) as FieldDef[]),
  ]);
  const L = (ar: string, en: string) => (locale === "en" ? en : ar);
  return (
    <FormBuilder
      id={form?.id ?? null}
      types={types.map((t) => ({ key: t.key, name: L(t.nameAr, t.nameEn), fields: t.fields.filter((f) => f.type !== "file" || true).map((f) => ({ key: f.key, name: L(f.labelAr, f.labelEn) })) }))}
      contactFields={contactFields.map((f) => ({ key: f.key, name: L(f.labelAr, f.labelEn) }))}
      initial={{
        name: form?.name ?? "",
        slug: form?.slug ?? "",
        titleAr: form?.titleAr ?? "",
        titleEn: form?.titleEn ?? "",
        introAr: form?.introAr ?? "",
        introEn: form?.introEn ?? "",
        fields: (form?.fields as s.FormFieldDef[]) ?? [
          { key: "name", labelAr: "الاسم", labelEn: "Name", type: "text", required: true, mapsTo: "contact.name" },
          { key: "phone", labelAr: "رقم الهاتف (واتساب)", labelEn: "Phone (WhatsApp)", type: "phone", required: true, mapsTo: "contact.phone" },
        ],
        createTypeKey: form?.createTypeKey ?? null,
        cardTitleTemplate: form?.cardTitleTemplate ?? "",
        tag: form?.tag ?? null,
        thanksAr: form?.thanksAr ?? "شكراً لك، وصلنا طلبك وسنتواصل معك قريباً.",
        thanksEn: form?.thanksEn ?? "Thank you, we received your request and will contact you soon.",
        active: form?.active ?? true,
      }}
    />
  );
}
