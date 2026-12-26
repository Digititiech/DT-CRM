"use server";
import { revalidatePath } from "next/cache";
import { actorOf, requireUser } from "@/lib/auth";
import { assertConfirmed } from "@/lib/delete/service";

/**
 * Every delete button in the company app calls one of these with the word the
 * user typed. Each checks the word again; the services check the role (RLS).
 */
type Result = { ok: true } | { ok: false; error: string };
async function run(word: string, f: (a: ReturnType<typeof actorOf>) => Promise<unknown>, paths: string[] = []): Promise<Result> {
  try {
    assertConfirmed(word);
    await f(actorOf(await requireUser()));
    for (const p of paths) revalidatePath(p);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}
const svc = () => import("@/lib/delete/service");

export async function deleteContactConfirmed(id: string, word: string) {
  return run(word, async (a) => (await import("@/lib/contacts/profile")).deleteContactData(a, id), ["/contacts"]);
}
/** Deletes many picked customers (each as a data-protection deletion). */
export async function deleteContactsConfirmed(target: string[] | { query: string }, word: string): Promise<{ ok: true; done: number; failed: number } | { ok: false; error: string }> {
  try {
    assertConfirmed(word);
    const bulk = await import("@/lib/contacts/bulk");
    const a = actorOf(await requireUser());
    const r = Array.isArray(target) ? await bulk.bulkContacts(a, target, { kind: "delete" }) : await bulk.bulkContactsByQuery(a, target.query, { kind: "delete" });
    revalidatePath("/contacts");
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}
export async function deleteWorkItemConfirmed(id: string, word: string) {
  return run(word, async (a) => (await svc()).deleteWorkItem(a, id, word), ["/boards"]);
}
export async function deleteConversationConfirmed(id: string, word: string) {
  return run(word, async (a) => (await svc()).deleteConversation(a, id, word), ["/inbox"]);
}
export async function deleteNumberConfirmed(id: string, word: string) {
  return run(word, async (a) => (await svc()).deleteNumber(a, id, word), ["/settings/numbers"]);
}
export async function deleteFormConfirmed(id: string, word: string) {
  return run(word, async (a) => (await svc()).deleteForm(a, id, word), ["/settings/forms"]);
}
export async function deleteWorkTypeConfirmed(key: string, word: string) {
  return run(word, async (a) => (await svc()).deleteWorkType(a, key, word), ["/settings/types"]);
}
export async function deleteEmployeeConfirmed(userId: string, word: string) {
  return run(word, async (a) => (await svc()).deleteEmployee(a, userId, word), ["/settings/users"]);
}
export async function deleteTaskConfirmed(id: string, word: string) {
  return run(word, async (a) => (await import("@/lib/tasks/service")).deleteTask(a, id), ["/tasks"]);
}
export async function deleteTagConfirmed(id: string, word: string) {
  return run(word, async (a) => (await import("@/lib/contacts/fields-admin")).deleteTag(a, id), ["/settings/fields", "/contacts"]);
}
export async function deleteTemplateConfirmed(id: string, word: string) {
  return run(word, async (a) => (await import("@/lib/templates/service")).deleteTemplate(a, id), ["/settings/templates"]);
}
export async function deleteRuleConfirmed(id: string, word: string) {
  return run(word, async (a) => (await import("@/lib/automation/rules")).deleteRule(a, id), ["/settings/automations"]);
}
export async function deleteListConfirmed(id: string, word: string) {
  return run(word, async (a) => (await import("@/lib/contacts/lists")).deleteList(a, id), ["/contacts"]);
}
