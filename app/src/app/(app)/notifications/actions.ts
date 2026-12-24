"use server";
import { revalidatePath } from "next/cache";
import { actorOf, requireUser } from "@/lib/auth";
import { setPushPref, subscribePush, unsubscribePush, type PushPref } from "@/lib/push/service";

type Result = { ok: true } | { ok: false; error: string };
const wrap = async (f: () => Promise<unknown>): Promise<Result> => {
  try {
    await f();
    revalidatePath("/notifications");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
};

export async function subscribePushAction(sub: { endpoint: string; keys: { p256dh: string; auth: string } }, device: string): Promise<Result> {
  return wrap(async () => subscribePush(actorOf(await requireUser()), sub, device));
}
export async function unsubscribePushAction(endpoint: string): Promise<Result> {
  return wrap(async () => unsubscribePush(actorOf(await requireUser()), endpoint));
}
export async function setPushPrefAction(pref: PushPref): Promise<Result> {
  return wrap(async () => setPushPref(actorOf(await requireUser()), pref));
}
