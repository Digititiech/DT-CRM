import type { Metadata } from "next";
import { publicMeta } from "@/lib/seo";
import { PAGES } from "../pages";
import { langNow } from "../shell";
import { WordsPage } from "../words-page";

export const dynamic = "force-dynamic";
export const generateMetadata = async (): Promise<Metadata> => publicMeta("/features", { ...PAGES[await langNow()]["/features"].meta, site: true });

export default function Page() {
  return <WordsPage path="/features" />;
}
