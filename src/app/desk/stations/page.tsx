import type { Metadata } from "next";
import { StationsPage } from "@/components/desk/StationsPage";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Ring stations" };

export default async function Page() {
  return <StationsPage initial={await deskPageData()} />;
}
