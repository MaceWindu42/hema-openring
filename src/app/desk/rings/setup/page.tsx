import type { Metadata } from "next";
import { headers } from "next/headers";
import { RingCards } from "@/components/desk/RingCards";
import { RingSetup } from "@/components/desk/RingSetup";
import { knownPlainAddress } from "@/lib/server/plain-address";
import { deskPageData } from "../../load-desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up the rings" };

// The walkthrough for the rings; with ?print=1, a card to print for each.
export default async function Page({ searchParams }: { searchParams: Promise<{ print?: string }> }) {
  const initial = await deskPageData();
  const plainAddress = knownPlainAddress((await headers()).get("host"));
  if ((await searchParams).print) return <RingCards ringCount={initial.tournament.ringCount} code={initial.tournament.eventCode} plainAddress={plainAddress} />;
  return <RingSetup initial={initial} plainAddress={plainAddress} />;
}
