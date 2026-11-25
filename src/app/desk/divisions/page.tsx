import type { Metadata } from "next";
import { DivisionsPage } from "@/components/desk/DivisionsPage";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Divisions" };

export default async function Page() {
  return <DivisionsPage initial={await deskPageData()} />;
}
