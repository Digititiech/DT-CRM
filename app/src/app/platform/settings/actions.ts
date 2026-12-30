"use server";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { savePlatformSection, type ConfigSection } from "@/lib/platform/config";

export async function saveConfigAction(section: ConfigSection, value: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const u = await getSessionUser();
    if (!u?.platformRole) throw new Error("forbidden");
    await savePlatformSection(u, section, value);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

type R = { ok: true } | { ok: false; error: string };
async function admin(fn: (u: { id: string }) => Promise<unknown>): Promise<R> {
  try {
    const u = await getSessionUser();
    if (u?.platformRole !== "admin") throw new Error("forbidden");
    await fn(u);
    revalidatePath("/platform/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function saveDriveClientAction(clientId: string, secret: string) {
  return admin(async () => (await import("@/lib/google/drive")).saveDriveClient({ clientId, secret }));
}
export async function disconnectDriveAction() {
  return admin(async () => (await import("@/lib/google/drive")).disconnectDrive());
}
export async function saveBackupAction(on: boolean, keep: number) {
  return admin(async () => (await import("@/lib/backup/service")).saveBackupSettings({ on, keep }));
}
export async function backupNowAction() {
  return admin(async () => (await import("@/lib/backup/service")).requestBackup());
}
/** Shows the recovery key (made on first use) to the platform admin only. */
export async function recoveryKeyAction(): Promise<{ ok: true; key: string } | { ok: false; error: string }> {
  let key = "";
  const r = await admin(async () => {
    key = await (await import("@/lib/backup/service")).recoveryKey();
  });
  return r.ok ? { ok: true, key } : r;
}

export async function saveMetaAppAction(v: import("@/lib/meta/app").MetaAppInput) {
  return admin(async (u) => {
    const { metaAppStatus, saveMetaApp } = await import("@/lib/meta/app");
    const before = await metaAppStatus();
    await saveMetaApp(v);
    const after = await metaAppStatus();
    const seen = (x: typeof before) => x && { appId: x.appId, version: x.graphVersion, configs: x.configs, approved: x.approved, humanAgent: x.humanAgent, testers: x.testers };
    const { getDb } = await import("@/db/client");
    const { auditLog } = await import("@/db/schema");
    await getDb().transaction(async (tx) => {
      const { sql } = await import("drizzle-orm");
      await tx.execute(sql`select set_config('app.role', 'admin', true)`);
      await tx.insert(auditLog).values({ companyId: sql`NULL`, actorUserId: u.id, entity: "platform", entityId: "meta_app", action: "platform.meta_app", data: { before: seen(before), after: seen(after), secretChanged: !!v.secret?.trim() } });
    });
  });
}

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Platform logo: PNG, JPG or WEBP up to 1 MB (no SVG: it can carry scripts). */
export async function uploadPlatformLogoAction(f: FormData): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  try {
    const u = await getSessionUser();
    if (u?.platformRole !== "admin") throw new Error("forbidden");
    const file = f.get("logo");
    if (!(file instanceof File) || !file.size) return { ok: false, error: "choose" };
    if (!LOGO_TYPES.includes(file.type)) return { ok: false, error: "type" };
    if (file.size > 1024 * 1024) return { ok: false, error: "size" };
    const { saveFile } = await import("@/lib/files/store");
    const path = await saveFile(Buffer.from(await file.arrayBuffer()), file.type, file.name);
    await savePlatformSection(u, "brand", { logo: path });
    revalidatePath("/", "layout");
    return { ok: true, path };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "error" };
  }
}

export async function removePlatformLogoAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  return saveConfigAction("brand", { logo: null });
}
