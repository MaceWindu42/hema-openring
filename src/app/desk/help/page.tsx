import type { Metadata } from "next";
import { HelpPage } from "@/components/desk/HelpPage";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "How a tournament runs" };

export default async function Page() {
  return <HelpPage initial={await deskPageData()} />;
}
