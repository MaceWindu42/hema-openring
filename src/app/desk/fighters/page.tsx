import type { Metadata } from "next";
import { FightersPage } from "@/components/desk/FightersPage";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fighters" };

export default async function Page() {
  return <FightersPage initial={await deskPageData()} />;
}
