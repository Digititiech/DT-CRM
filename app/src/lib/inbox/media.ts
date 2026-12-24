import { eq } from "drizzle-orm";
import { withSystem } from "@/db/client";
import * as s from "@/db/schema";
import { messaging } from "@/lib/messaging";
import { saveFile } from "@/lib/files/store";

/** Copy an inbound media file from the provider into our own store (and backups). */
export async function copyInboundMedia(companyId: string, messageId: string, ref: string, filename?: string) {
  const { data, mime } = await messaging().fetchMedia(ref);
  const rel = await saveFile(data, mime, filename);
  await withSystem(companyId, (tx) =>
    tx.update(s.message).set({ mediaPath: `file:${rel}`, mediaMime: mime }).where(eq(s.message.id, messageId)),
  );
}
