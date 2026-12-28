"use server";
import { revalidatePath } from "next/cache";
import { actorOf, requireUser } from "@/lib/auth";
import { saveForm } from "@/lib/forms/service";
import type { FormFieldDef } from "@/db/schema";

export type FormInput = {
  name: string;
  slug: string;
  titleAr: string;
  titleEn: string;
  introAr: string;
  introEn: string;
  fields: FormFieldDef[];
  createTypeKey: string | null;
  cardTitleTemplate?: string | null;
  tag: string | null;
  duplicateRule?: string | null;
  thanksAr: string;
  thanksEn: string;
  active: boolean;
};

export async function saveFormAction(id: string | null, v: FormInput): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    const u = await requireUser();
    const fid = await saveForm(actorOf(u), id, v);
    revalidatePath("/settings/forms");
    return { ok: true, id: fid };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}
