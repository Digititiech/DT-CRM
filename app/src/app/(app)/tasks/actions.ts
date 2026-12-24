"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertFeature } from "@/lib/guard";
import { createTask, deleteTask, setTaskDone, updateTask, type TaskInput } from "@/lib/tasks/service";

type Result = { ok: true } | { ok: false; error: string };

const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "failed" });

function read(form: FormData): TaskInput {
  const due = String(form.get("dueAt") ?? "");
  const remind = String(form.get("remindMinutes") ?? "");
  return {
    title: String(form.get("title") ?? ""),
    notes: String(form.get("notes") ?? "") || null,
    dueAt: due ? new Date(due) : null,
    remindMinutes: remind ? Number(remind) : null,
    assigneeUserId: String(form.get("assigneeUserId") ?? "") || null,
    contactId: String(form.get("contactId") ?? "") || null,
    workItemId: String(form.get("workItemId") ?? "") || null,
    conversationId: String(form.get("conversationId") ?? "") || null,
  };
}

function refresh() {
  revalidatePath("/tasks");
  revalidatePath("/", "layout");
}

export async function saveTaskAction(id: string | null, form: FormData): Promise<Result> {
  try {
    const user = await assertFeature("tasks", "write");
    const v = read(form);
    if (v.dueAt && Number.isNaN(v.dueAt.getTime())) return { ok: false, error: "bad date" };
    if (id) await updateTask(actorOf(user), id, v);
    else await createTask(actorOf(user), v);
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function toggleTaskAction(id: string, done: boolean): Promise<Result> {
  try {
    const user = await assertFeature("tasks", "write");
    await setTaskDone(actorOf(user), id, done);
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteTaskAction(id: string): Promise<Result> {
  try {
    const user = await assertFeature("tasks", "write");
    await deleteTask(actorOf(user), id);
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
