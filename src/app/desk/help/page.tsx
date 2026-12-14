import type { Metadata } from "next";
import { HelpPage } from "@/components/desk/HelpPage";
import { noteUsage } from "@/lib/server/usage-counts";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "How a tournament runs" };

export default async function Page() {
  // Counted for the event report the organiser may send (Settings, Send a report).
  noteUsage("helpOpens");
  // A check-in helper may read it too.
  return <HelpPage initial={await deskPageData({ helpers: true })} />;
}
