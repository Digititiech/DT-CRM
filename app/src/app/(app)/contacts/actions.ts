"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { actorOf } from "@/lib/auth";
import { assertFeature } from "@/lib/guard";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { CONTACT_FIELDS_KEY, type FieldDef } from "@/lib/work/defaults";
import { mergeFiles, parseFieldForm } from "@/lib/work/form";
import { assignOwner, createContact, createWorkItem, getContact, setFollowers, updateContact } from "@/lib/work/service";

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "error" });
async function actor(feature: "contacts" | "assignment" = "contacts") {
  return actorOf(await assertFeature(feature, "write"));
}

export async function createContactAction(f: FormData): Promise<Result> {
  let id: string;
  try {
    const c = await createContact(await actor(), { phone: String(f.get("phone")), name: String(f.get("name") ?? "") });
    id = c.id;
  } catch (e) {
    return fail(e);
  }
  redirect(`/contacts/${id}`);
}

export async function saveContactAction(id: string, f: FormData): Promise<Result> {
  try {
    const a = await actor();
    const fields = await withActor(a, async (tx) => ((await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY)))[0]?.value ?? []) as FieldDef[]);
    const current = await getContact(a, id);
    const parsed = await parseFieldForm(fields, f);
    await updateContact(a, id, {
      name: String(f.get("name") ?? "") || null,
      email: String(f.get("email") ?? "") || null,
      custom: mergeFiles((current?.contact.custom ?? {}) as Record<string, unknown>, parsed),
    });
    revalidatePath(`/contacts/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function assignOwnerAction(id: string, f: FormData): Promise<Result> {
  try {
    await assignOwner(await actor("assignment"), id, String(f.get("owner") || "") || null);
    revalidatePath(`/contacts/${id}`);
    revalidatePath("/assign");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setFollowersAction(id: string, f: FormData): Promise<Result> {
  try {
    await setFollowers(await actor("assignment"), id, f.getAll("followers").map(String));
    revalidatePath(`/contacts/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function newTicketAction(contactId: string, f: FormData): Promise<Result> {
  let id: string;
  try {
    const item = await createWorkItem(await actor(), { typeKey: String(f.get("type")), contactId, title: String(f.get("title") ?? "") || undefined });
    id = item.id;
  } catch (e) {
    return fail(e);
  }
  redirect(`/work/item/${id}`);
}

export async function dndAction(id: string, on: boolean): Promise<Result> {
  try {
    const { setDnd } = await import("@/lib/contacts/profile");
    await setDnd(await actor(), id, on);
    revalidatePath(`/contacts/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function archiveContactAction(id: string, archived: boolean): Promise<Result> {
  try {
    const { setArchived } = await import("@/lib/contacts/profile");
    await setArchived(await actor(), id, archived);
    revalidatePath(`/contacts/${id}`);
    revalidatePath("/contacts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteContactAction(id: string, confirmPhone: string): Promise<Result> {
  try {
    const { deleteContactData } = await import("@/lib/contacts/profile");
    await deleteContactData(await actor(), id, confirmPhone);
  } catch (e) {
    return fail(e);
  }
  redirect("/contacts");
}
