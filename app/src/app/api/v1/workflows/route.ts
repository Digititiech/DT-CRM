import { api } from "@/lib/integrations/api";
import { listWorkflows } from "@/lib/integrations/api-more";

export const dynamic = "force-dynamic";
export const GET = api("workflows:read", ({ tx }) => listWorkflows(tx));
