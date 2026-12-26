"use server";
import { revalidatePath } from "next/cache";
import { actorOf, requireUser } from "@/lib/auth";
import * as svc from "@/lib/integrations/service";

type R<T = undefined> = { ok: true; value?: T } | { ok: false; error: string };
async function run<T>(fn: () => Promise<T>, path = "/settings/integrations"): Promise<R<T>> {
  try {
    const value = await fn();
    revalidatePath(path, "layout");
    return { ok: true, value };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}
const me = async () => actorOf(await requireUser());

export async function requestIntegrationAction(key: string, note: string) {
  return run(async () => svc.requestIntegration(await me(), key, note));
}
export async function createApiKeyAction(name: string, scopes: string[]) {
  return run(async () => svc.createApiKey(await me(), { name, scopes }));
}
export async function revokeApiKeyAction(id: string) {
  return run(async () => svc.revokeApiKey(await me(), id));
}
export async function createWebhookAction(v: { name: string; url: string; events: string[] }) {
  return run(async () => svc.createWebhook(await me(), v));
}
export async function updateWebhookAction(id: string, v: { name?: string; url?: string; events?: string[]; active?: boolean }) {
  return run(async () => svc.updateWebhook(await me(), id, v));
}
export async function rotateWebhookAction(id: string) {
  return run(async () => svc.rotateWebhookSecret(await me(), id));
}
export async function deleteWebhookAction(id: string, word: string) {
  return run(async () => {
    const { assertConfirmed } = await import("@/lib/delete/service");
    assertConfirmed(word);
    return svc.deleteWebhook(await me(), id);
  });
}
export async function testWebhookAction(id: string) {
  return run(async () => svc.testWebhook(await me(), id));
}
