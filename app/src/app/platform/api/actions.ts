"use server";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { assertConfirmed } from "@/lib/delete/service";
import * as svc from "@/lib/platform-api/service";
import type { PlatformActor } from "@/lib/platform/staff";

type R = { ok: true; value?: unknown } | { ok: false; error: string };
/** The services check that this is the platform admin. */
async function run(fn: (by: PlatformActor) => Promise<unknown>): Promise<R> {
  try {
    const u = await getSessionUser();
    if (!u || u.platformRole !== "admin") throw new Error("forbidden");
    const value = await fn({ id: u.loginId, platformRole: u.platformRole, platformPermissions: u.platformPermissions });
    revalidatePath("/platform/api");
    return { ok: true, value };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function createKeyAction(v: { name: string; scopes: string[]; ips: string; days: number }) {
  return run((by) => svc.createPlatformKey(by, { name: v.name, scopes: v.scopes, allowedIps: v.ips.split(/[\s,،]+/), expiresAt: v.days > 0 ? new Date(Date.now() + v.days * 86_400_000) : null }));
}
export async function revokeKeyAction(id: string) {
  return run((by) => svc.revokePlatformKey(by, id));
}
export async function createHookAction(v: { name: string; url: string; events: string[] }) {
  return run((by) => svc.createPlatformWebhook(by, v));
}
export async function updateHookAction(id: string, v: { active?: boolean }) {
  return run((by) => svc.updatePlatformWebhook(by, id, v));
}
export async function rotateHookAction(id: string) {
  return run((by) => svc.rotatePlatformSecret(by, id));
}
export async function deleteHookAction(id: string, word: string) {
  return run((by) => {
    assertConfirmed(word);
    return svc.deletePlatformWebhook(by, id);
  });
}
export async function testHookAction(id: string) {
  return run((by) => svc.testPlatformWebhook(by, id));
}
