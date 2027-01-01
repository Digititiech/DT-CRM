"use server";
import { companyDial } from "@/lib/settings/company";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { actorOf } from "@/lib/auth";
import { addCustomerError } from "@/lib/work/add-customer-error";
import { assertFeature } from "@/lib/guard";
import { withActor } from "@/db/client";
import * as s from "@/db/schema";
import { CONTACT_FIELDS_KEY, type FieldDef } from "@/lib/work/defaults";
import { mergeFiles, parseFieldForm } from "@/lib/work/form";
import { assignOwner, createContact, createWorkItem, getContact, setFollowers, updateContact } from "@/lib/work/service";

type Result = { ok: true } | { ok: false; error: string };
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "error" });
async function actor(feature: "contacts" | "assignment" | "tags" = "contacts") {
  return actorOf(await assertFeature(feature, "write"));
}

export async function createContactAction(f: FormData): Promise<Result> {
  let id: string;
  try {
    const c = await createContact(await actor(), { phone: String(f.get("phone")), name: String(f.get("name") ?? "") });
    id = c.id;
  } catch (e) {
    return addCustomerError(e);
  }
  redirect(`/contacts/${id}`);
}

export async function saveContactAction(id: string, f: FormData): Promise<Result> {
  try {
    const a = await actor();
    const fields = await withActor(a, async (tx) => ((await tx.select().from(s.setting).where(eq(s.setting.key, CONTACT_FIELDS_KEY)))[0]?.value ?? []) as FieldDef[]);
    const current = await getContact(a, id);
    const parsed = await parseFieldForm(fields, f);
    const phoneIn = String(f.get("phone") ?? "").trim();
    const { normalizePhone } = await import("@/lib/phone/countries");
    const phone = phoneIn ? normalizePhone(phoneIn, await withActor(a, companyDial))?.digits : undefined;
    if (phoneIn && !phone) {
      const { getTranslations } = await import("next-intl/server");
      return { ok: false, error: (await getTranslations("phone"))("invalid") };
    }
    await updateContact(a, id, {
      name: String(f.get("name") ?? "") || null,
      email: String(f.get("email") ?? "") || null,
      phone,
      custom: mergeFiles((current?.contact.custom ?? {}) as Record<string, unknown>, parsed),
    });
    revalidatePath(`/contacts/${id}`);
    return { ok: true };
  } catch (e) {
    const { PhoneTakenError } = await import("@/lib/work/service");
    if (e instanceof PhoneTakenError) {
      const { getTranslations } = await import("next-intl/server");
      return { ok: false, error: (await getTranslations("contacts.profile"))("phoneTaken") };
    }
    return fail(e);
  }
}

/** Owner picker in the profile header: saves on change. */
export async function setOwnerAction(id: string, owner: string | null): Promise<Result> {
  try {
    await assignOwner(await actor("assignment"), id, owner || null);
    revalidatePath(`/contacts/${id}`);
    revalidatePath("/assign");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setFollowerIdsAction(id: string, ids: string[]): Promise<Result> {
  try {
    await setFollowers(await actor("assignment"), id, ids);
    revalidatePath(`/contacts/${id}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setTagsAction(id: string, names: string[]): Promise<Result> {
  try {
    const { setContactTags } = await import("@/lib/work/service");
    await setContactTags(await actor("tags"), id, names);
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
    const u = await assertFeature("contacts", "write");
    const item = await createWorkItem(actorOf(u), { byName: u.name, typeKey: String(f.get("type")), contactId, title: String(f.get("title") ?? "") || undefined });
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


/** Merge the customer with this phone into the open one. */
export async function mergeContactAction(keepId: string, otherPhone: string): Promise<Result> {
  try {
    const a = await actor();
    const { toInternational } = await import("@/lib/forms/phone");
    const { mergeContacts } = await import("@/lib/contacts/merge");
    const phone = toInternational(otherPhone, await withActor(a, companyDial)) ?? otherPhone.replace(/\D/g, "");
    const [other] = await withActor(a, (tx) => tx.select({ id: s.contact.id }).from(s.contact).where(eq(s.contact.phone, phone)));
    if (!other) return { ok: false, error: "no customer with that phone" };
    await mergeContacts(a, keepId, other.id);
    revalidatePath(`/contacts/${keepId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveListAction(query: string, f: FormData): Promise<Result> {
  try {
    const u = await assertFeature("contacts", "read");
    const { saveList } = await import("@/lib/contacts/lists");
    await saveList(actorOf(u), String(f.get("name") ?? ""), query, f.get("shared") === "on");
    revalidatePath("/contacts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteListAction(id: string) {
  const u = await assertFeature("contacts", "read");
  const { deleteList } = await import("@/lib/contacts/lists");
  await deleteList(actorOf(u), id);
  revalidatePath("/contacts");
}

/** One action (owner, tag, archive, do-not-disturb) on the picked customers. */
export async function bulkAction(target: string[] | { query: string }, action: import("@/lib/contacts/bulk").BulkAction): Promise<{ ok: true; done: number; failed: number } | { ok: false; error: string }> {
  try {
    if (action.kind === "delete") throw new Error("use the delete confirmation");
    const bulk = await import("@/lib/contacts/bulk");
    const r = Array.isArray(target) ? await bulk.bulkContacts(await actor(), target, action) : await bulk.bulkContactsByQuery(await actor(), target.query, action);
    revalidatePath("/contacts");
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

/** Smart lists page: rename, share, show as a tab, reorder, duplicate. */
export async function updateListAction(id: string, v: { name?: string; shared?: boolean; pinned?: boolean }): Promise<Result> {
  try {
    const { updateList } = await import("@/lib/contacts/lists");
    await updateList(await actor(), id, v);
    revalidatePath("/contacts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
export async function reorderListsAction(ids: string[]): Promise<Result> {
  try {
    const { reorderLists } = await import("@/lib/contacts/lists");
    await reorderLists(await actor(), ids);
    revalidatePath("/contacts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
export async function duplicateListAction(id: string, copyLabel: string): Promise<Result> {
  try {
    const { duplicateList } = await import("@/lib/contacts/lists");
    await duplicateList(await actor(), id, copyLabel);
    revalidatePath("/contacts");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Values customers have in a field (for the advanced filter's value list), most used first. */
export async function fieldValuesAction(f: string): Promise<{ value: string; n: number }[]> {
  if (f !== "source" && !/^field\.[\w-]{1,80}$/.test(f)) return [];
  const a = actorOf(await assertFeature("contacts", "read"));
  const { fieldValues } = await import("@/lib/contacts/rules");
  return withActor(a, (tx) => fieldValues(tx as never, f));
}
