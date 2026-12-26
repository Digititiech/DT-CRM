import { api, body } from "@/lib/integrations/api";
import { createTaskApi, listTasksApi } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("tasks:read", ({ tx }, req) => listTasksApi(tx, new URL(req.url)));
export const POST = api("tasks:write", async ({ tx, companyId }, req) => createTaskApi(tx, companyId, await body(req)));
