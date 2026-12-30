"use server";
import { revalidatePath } from "next/cache";
import { actorOf } from "@/lib/auth";
import { assertFeature } from "@/lib/guard";
import { linkAsset, setModules, SOCIAL_MODULES, testAsset, unlinkAsset, type AssetKind, type SocialModule, type TestResult } from "@/lib/meta/links";
import { MetaError } from "@/lib/meta/graph";

type R = { ok: true } | { ok: false; error: string };
const KNOWN = ["taken", "waiting_approval", "permission_missing", "not_shared", "choose_module", "try_later", "word"];

async function run(fn: (a: ReturnType<typeof actorOf>) => Promise<unknown>): Promise<R> {
  try {
    const u = await assertFeature("meta", "write");
    if (u.role !== "admin" || u.companyIsDemo) throw new Error("forbidden");
    await fn(actorOf(u));
    revalidatePath("/settings/integrations/meta");
    return { ok: true };
  } catch (e) {
    const m = e instanceof MetaError ? `meta_${e.kind}` : e instanceof Error ? e.message : "";
    if (!m.startsWith("meta_") && !KNOWN.includes(m)) console.error("meta link action failed", e instanceof Error ? e.name : "error");
    return { ok: false, error: m.startsWith("meta_") || KNOWN.includes(m) ? m : "other" };
  }
}
const mods = (v: string[]) => SOCIAL_MODULES.filter((m) => v.includes(m)) as SocialModule[];

export async function linkAction(connectionId: string, kind: AssetKind, id: string, modules: string[]) {
  return run((a) => linkAsset(a, connectionId, kind, id, mods(modules)));
}
export async function modulesAction(id: string, modules: string[]) {
  return run((a) => setModules(a, id, mods(modules)));
}
export async function testAction(id: string): Promise<(R & { result?: undefined }) | { ok: true; result: TestResult }> {
  let result: TestResult | null = null;
  const r = await run(async (a) => { result = await testAsset(a, id); });
  return r.ok && result ? { ok: true, result } : r;
}
export async function unlinkAction(id: string, word: string) {
  return run(async (a) => {
    if (word.trim() !== "فك الربط" && word.trim().toLowerCase() !== "unlink") throw new Error("word");
    await unlinkAsset(a, id);
  });
}
