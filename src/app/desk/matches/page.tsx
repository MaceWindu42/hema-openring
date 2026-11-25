import type { Metadata } from "next";
import { MatchesPage } from "@/components/desk/MatchesPage";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Matches" };

// "?ring=3" opens on ring 3, "?ring=all" on every ring, and "?day=<id>" on
// another day than the one running.
export default async function Page({ searchParams }: { searchParams: Promise<{ ring?: string; day?: string }> }) {
  const { ring, day } = await searchParams;
  return <MatchesPage initial={await deskPageData()} ring={ring} day={day} />;
}
