import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

/** Local-disk file store behind a tiny interface (S3-compatible later). */
const root = () => process.env.FILES_DIR ?? path.join(process.cwd(), ".files");

const extByMime: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "audio/ogg": ".ogg",
  "audio/mpeg": ".mp3",
  "video/mp4": ".mp4",
  "application/pdf": ".pdf",
};

export async function saveFile(data: Buffer, mime: string, filename?: string): Promise<string> {
  const day = new Date().toISOString().slice(0, 10);
  const ext = (filename && path.extname(filename).toLowerCase().replace(/[^.a-z0-9]/g, "")) || extByMime[mime.split(";")[0]] || ".bin";
  const rel = path.join(day, `${randomUUID()}${ext}`);
  await mkdir(path.join(root(), day), { recursive: true });
  await writeFile(path.join(root(), rel), data);
  return rel;
}

export async function loadFile(rel: string): Promise<Buffer> {
  const full = path.resolve(root(), rel);
  if (!full.startsWith(path.resolve(root()) + path.sep)) throw new Error("invalid file path");
  return readFile(full);
}
