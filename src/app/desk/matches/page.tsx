import type { Metadata } from "next";
import { MatchesPage } from "@/components/desk/MatchesPage";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Matches" };

// "?ring=3" opens on ring 3, "?ring=all" on every ring.
export default async function Page({ searchParams }: { searchParams: Promise<{ ring?: string }> }) {
  const { ring } = await searchParams;
  return <MatchesPage initial={await deskPageData()} ring={ring} />;
}
