import { llmsAnswer } from "@/lib/llms";

export const dynamic = "force-dynamic";
export const GET = () => llmsAnswer(false);
