import { actorOf, getSessionUser } from "@/lib/auth";
import { getContact, getWorkItem } from "@/lib/work/service";
import { loadFile } from "@/lib/files/store";
import type { StoredFile } from "@/lib/work/form";

/** Field attachments, served only when the user can see the record (RLS). */
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string; field: string; index: string }> }) {
  const user = await getSessionUser();
  if (!user) return new Response("unauthorized", { status: 401 });
  const { kind, id, field, index } = await params;
  const a = actorOf(user);
  let data: Record<string, unknown> | undefined;
  if (kind === "contact") data = (await getContact(a, id))?.contact.custom as Record<string, unknown> | undefined;
  else if (kind === "work") data = (await getWorkItem(a, id))?.item.data as Record<string, unknown> | undefined;
  const files = data?.[field];
  const file = Array.isArray(files) ? (files[Number(index)] as StoredFile | undefined) : undefined;
  if (!file) return new Response("not found", { status: 404 });
  const body = await loadFile(file.path);
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
