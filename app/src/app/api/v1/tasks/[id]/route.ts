import { api, body } from "@/lib/integrations/api";
import { patchTask } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const PATCH = api("tasks:write", async ({ tx }, req, p) => patchTask(tx, p.id, await body(req)));
