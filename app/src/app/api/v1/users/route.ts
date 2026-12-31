import { api } from "@/lib/integrations/api";
import { featuresOf } from "@/lib/platform/rollout";
import { listUsersApi } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("users:read", async ({ tx, companyId }) => listUsersApi(tx, await featuresOf(tx, companyId)));
