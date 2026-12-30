/**
 * The platform's one Meta app, owned by the operator (spec §13). Typed into the platform's settings by the platform
 * admin; the secret is sealed and never sent back to a page. Until Meta approves a module it works only for the
 * companies the platform admin lists as testers, and shows "waiting for approval" to everyone else.
 */
import { randomBytes } from "node:crypto";
import { getDb, type Db } from "@/db/client";
import { seal, unseal } from "@/lib/crypto/seal";
import { readPlatform, writePlatform } from "@/lib/platform/kv";

const KEY = "meta_app";
const PURPOSE = "meta-app";
export const META_MODULES = ["messages", "comments", "whatsapp"] as const;
export type MetaModule = (typeof META_MODULES)[number];

/** Login configurations made in the Meta app, one per module: each asks only for that module's permissions. */
export type MetaConfigs = Partial<Record<MetaModule, string>>;
type Saved = { configs: MetaConfigs; appId: string; secret: string; verifyToken: string; graphVersion: string; approved: MetaModule[]; humanAgent: boolean; testers: string[] };
export type MetaAppStatus = Omit<Saved, "secret"> & { hasSecret: boolean };

export async function metaAppStatus(db: Db = getDb()): Promise<MetaAppStatus | null> {
  const v = await readPlatform<Saved>(KEY, db);
  if (!v) return null;
  const { secret, ...rest } = { ...v, configs: v.configs ?? {} };
  return { ...rest, hasSecret: !!secret };
}

export async function metaAppSecret(db: Db = getDb()) {
  const v = await readPlatform<Saved>(KEY, db);
  return v?.secret ? unseal(v.secret, PURPOSE) : null;
}

export type MetaAppInput = { configs?: Record<string, string>; appId: string; secret?: string; graphVersion: string; approved?: string[]; humanAgent?: boolean; testers?: string[] };
/** A blank secret keeps the saved one, but never for another app. */
export async function saveMetaApp(v: MetaAppInput, db: Db = getDb()) {
  const appId = v.appId.trim(), secret = v.secret?.trim() ?? "", graphVersion = v.graphVersion.trim();
  if (!/^\d{5,25}$/.test(appId)) throw new Error("appId");
  if (!/^v\d{1,3}\.\d$/.test(graphVersion)) throw new Error("graphVersion");
  const cur = await readPlatform<Saved>(KEY, db);
  const same = cur?.appId === appId ? cur : null;
  if (!secret && !same?.secret) throw new Error("secret");
  if (secret && !/^[0-9a-f]{32}$/i.test(secret)) throw new Error("secret");
  const wanted = v.configs ?? same?.configs ?? {};
  const configs: MetaConfigs = {};
  for (const m of META_MODULES) {
    const c = String(wanted[m as keyof typeof wanted] ?? "").trim();
    if (c && !/^\d{5,25}$/.test(c)) throw new Error("configs");
    if (c) configs[m] = c;
  }
  const next: Saved = {
    configs,
    appId,
    secret: secret ? seal(secret, PURPOSE) : same!.secret,
    verifyToken: same?.verifyToken ?? randomBytes(24).toString("hex"),
    graphVersion,
    // Approvals belong to one app: another app starts with none.
    approved: META_MODULES.filter((m) => (v.approved ?? same?.approved ?? []).includes(m)),
    humanAgent: v.humanAgent ?? same?.humanAgent ?? false,
    testers: [...new Set(v.testers ?? same?.testers ?? [])],
  };
  await writePlatform(KEY, next, db);
}

export type ModuleAccess = "ready" | "waiting_approval" | "not_set_up";
export function moduleAccess(app: MetaAppStatus | null, module: MetaModule, companyId: string): ModuleAccess {
  if (!app?.hasSecret) return "not_set_up";
  return app.approved.includes(module) || app.testers.includes(companyId) ? "ready" : "waiting_approval";
}
