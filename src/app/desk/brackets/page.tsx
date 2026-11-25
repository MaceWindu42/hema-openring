import type { Metadata } from "next";
import { BracketsPage } from "@/components/desk/BracketsPage";
import { getDb } from "@/lib/server/db";
import { loadPublicDivisions } from "@/lib/server/divisions";
import { deskPageData } from "../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pools and brackets" };

// Every division's pool tables and bracket, one division at a time:
// "?division=<id>" opens on one, and "?day=<id>" on a day's divisions.
export default async function Page({ searchParams }: { searchParams: Promise<{ division?: string; day?: string }> }) {
  const { division, day } = await searchParams;
  const initial = await deskPageData();
  return <BracketsPage initial={initial} shown={await loadPublicDivisions(await getDb())} division={division} day={day} />;
}
