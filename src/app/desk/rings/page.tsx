import type { Metadata } from "next";
import { RingsPage } from "@/components/desk/RingsPage";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Rings and screens" };

export default async function Page() {
  return <RingsPage initial={await deskPageData()} />;
}
