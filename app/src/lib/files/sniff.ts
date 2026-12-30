/**
 * Works out a file's real type from its first bytes, so a WhatsApp video or voice note is served
 * and saved as .mp4 / .ogg (and so on) even when the stored name or the sender gave no type.
 */
const has = (b: Uint8Array, at: number, sig: number[]) => sig.every((x, i) => b[at + i] === x);
const ascii = (b: Uint8Array, at: number, s: string) => has(b, at, [...s].map((c) => c.charCodeAt(0)));

export function sniffType(buf: Uint8Array): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  if (has(buf, 0, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", ext: "jpg" };
  if (has(buf, 0, [0x89, 0x50, 0x4e, 0x47])) return { mime: "image/png", ext: "png" };
  if (ascii(buf, 0, "GIF8")) return { mime: "image/gif", ext: "gif" };
  if (ascii(buf, 0, "RIFF") && ascii(buf, 8, "WEBP")) return { mime: "image/webp", ext: "webp" };
  if (ascii(buf, 0, "RIFF") && ascii(buf, 8, "WAVE")) return { mime: "audio/wav", ext: "wav" };
  if (ascii(buf, 0, "%PDF")) return { mime: "application/pdf", ext: "pdf" };
  if (ascii(buf, 0, "OggS")) return { mime: "audio/ogg", ext: "ogg" };
  if (ascii(buf, 0, "ID3") || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return { mime: "audio/mpeg", ext: "mp3" };
  if (has(buf, 0, [0x1a, 0x45, 0xdf, 0xa3])) return { mime: "video/webm", ext: "webm" };
  if (ascii(buf, 4, "ftyp")) {
    const brand = String.fromCharCode(...buf.slice(8, 12));
    if (/^3g/.test(brand)) return { mime: "video/3gpp", ext: "3gp" };
    if (/^(M4A |M4B )/.test(brand)) return { mime: "audio/mp4", ext: "m4a" };
    if (/^qt/.test(brand)) return { mime: "video/quicktime", ext: "mov" };
    if (/^(heic|heix|mif1)/.test(brand)) return { mime: "image/heic", ext: "heic" };
    return { mime: "video/mp4", ext: "mp4" };
  }
  if (has(buf, 0, [0x50, 0x4b, 0x03, 0x04])) {
    // Office files are zip archives; the first entry's name tells which.
    const head = new TextDecoder("latin1").decode(buf.slice(0, 2000));
    if (head.includes("word/")) return { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx" };
    if (head.includes("xl/")) return { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ext: "xlsx" };
    if (head.includes("ppt/")) return { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ext: "pptx" };
    return { mime: "application/zip", ext: "zip" };
  }
  return null;
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "video/mp4": "mp4", "video/3gpp": "3gp", "video/quicktime": "mov", "video/webm": "webm",
  "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "application/pdf": "pdf",
};

/** The type to serve: what the bytes say (keeping the stored type's details when they agree), else the stored type, else a generic file. */
export function resolveType(buf: Uint8Array, given: string | null | undefined): { mime: string; ext: string } {
  const g = given?.split(";")[0].trim().toLowerCase();
  const sniffed = sniffType(buf);
  // The same container holds sound alone: a recording from the browser is audio, not an empty video.
  if (sniffed && g?.startsWith("audio/") && /^video\/(webm|mp4)$/.test(sniffed.mime)) return { mime: given!, ext: sniffed.ext === "mp4" ? "m4a" : "webm" };
  if (sniffed) return g === sniffed.mime ? { mime: given!, ext: sniffed.ext } : sniffed;
  if (g && g !== "application/octet-stream") return { mime: given!, ext: EXT[g] ?? "bin" };
  return { mime: "application/octet-stream", ext: "bin" };
}
