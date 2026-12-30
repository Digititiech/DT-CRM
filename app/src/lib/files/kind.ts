import type { MediaKind } from "@/lib/messaging/types";

/** WhatsApp's own limit for a video; the same for every file a chat sends. */
export const MAX_FILE = 16 * 1024 * 1024;
export const MAX_FILES = 10;

export function kindOf(mime: string): MediaKind {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "document";
}
