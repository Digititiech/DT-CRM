import { eq } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import * as s from "@/db/schema";

/** One platform_setting row, read and written whole. Give each writer (page, worker) its own key. */
export async function readPlatform<T>(key: string, db: Db = getDb()): Promise<T | null> {
  const [row] = await db.select({ value: s.platformSetting.value }).from(s.platformSetting).where(eq(s.platformSetting.key, key));
  return (row?.value as T | undefined) ?? null;
}
export async function writePlatform(key: string, value: unknown, db: Db = getDb()) {
  await db.insert(s.platformSetting).values({ key, value }).onConflictDoUpdate({ target: s.platformSetting.key, set: { value, updatedAt: new Date() } });
}
