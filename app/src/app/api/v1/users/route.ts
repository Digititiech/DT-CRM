import { api } from "@/lib/integrations/api";
import { listUsersApi } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("users:read", ({ tx }) => listUsersApi(tx));
