import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { PosterPrint } from "@/components/desk/PosterPrint";
import { getTournament } from "@/lib/server/auth";
import { requireOrganiserPage } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { knownPlainAddress } from "@/lib/server/plain-address";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Poster for the live page" };

// A poster for the door: the live page's address in large letters and as a
// QR code, made here with no internet, and a line for the spectators'
// Wi-Fi. From Rings and screens.
export default async function Page() {
  const db = await getDb();
  const tournament = await getTournament(db);
  if (!tournament) redirect("/setup");
  // Organisers only: a check-in helper is told they cannot open it.
  await requireOrganiserPage();
  return <PosterPrint eventName={tournament.name} plainAddress={knownPlainAddress((await headers()).get("host"))} />;
}
