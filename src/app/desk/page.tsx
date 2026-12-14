import type { Metadata } from "next";
import { TodayPage } from "@/components/desk/TodayPage";
import { deskPageData } from "./load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Today" };

// The organiser desk's home page. "?day=<id>" opens it on another day
// than the one running.
export default async function DeskPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { day } = await searchParams;
  // A check-in helper sees it read-only.
  return <TodayPage initial={await deskPageData({ helpers: true })} day={day} />;
}
