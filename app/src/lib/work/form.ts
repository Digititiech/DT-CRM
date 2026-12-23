import { saveFile } from "@/lib/files/store";
import type { FieldDef } from "./defaults";

export type StoredFile = { path: string; name: string; mime: string };
const MAX = 16 * 1024 * 1024;

/** Reads field values from a form; files are saved and stored as references. */
export async function parseFieldForm(fields: FieldDef[], form: FormData, prefix = "f_") {
  const data: Record<string, unknown> = {};
  for (const f of fields) {
    const name = prefix + f.key;
    if (f.type === "file") {
      const files = form.getAll(name).filter((x): x is File => x instanceof File && x.size > 0);
      if (!files.length) continue;
      const stored: StoredFile[] = [];
      for (const file of files) {
        if (file.size > MAX) throw new Error("file too large");
        const path = await saveFile(Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream", file.name);
        stored.push({ path, name: file.name, mime: file.type || "application/octet-stream" });
      }
      data[`__append__${f.key}`] = stored;
      continue;
    }
    if (f.type === "multiselect") {
      if (form.has(name) || form.has(`${name}__present`)) data[f.key] = form.getAll(name).map(String);
      continue;
    }
    if (form.has(name)) data[f.key] = String(form.get(name) ?? "");
  }
  return data;
}

/** Applies appended files onto existing data. */
export function mergeFiles(existing: Record<string, unknown>, parsed: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (k.startsWith("__append__")) {
      const key = k.slice("__append__".length);
      const prev = Array.isArray(existing[key]) ? (existing[key] as StoredFile[]) : [];
      out[key] = [...prev, ...(v as StoredFile[])];
    } else out[k] = v;
  }
  return out;
}
