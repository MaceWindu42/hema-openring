import type { Metadata } from "next";
import { TodayPage } from "@/components/desk/TodayPage";
import { deskPageData } from "./load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Today" };

// The organiser desk's home page.
export default async function DeskPage() {
  return <TodayPage initial={await deskPageData()} />;
}
