import { platformApi } from "@/lib/platform-api/router";

export const dynamic = "force-dynamic";

const handle = async (req: Request, { params }: { params: Promise<{ path: string[] }> }) => platformApi(req, (await params).path);
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
