import { api, body } from "@/lib/integrations/api";
import { createTag, listTags } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("tags:read", ({ tx }) => listTags(tx));
export const POST = api("tags:write", async ({ tx }, req) => createTag(tx, await body(req)));
