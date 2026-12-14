import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { FighterSchedulePrint } from "@/components/desk/FighterSchedulePrint";
import { getTournament } from "@/lib/server/auth";
import { requireOrganiserPage } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { knownPlainAddress } from "@/lib/server/plain-address";
import { loadFighterSchedule } from "@/lib/server/schedule";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fighter schedule" };

// Everyone's own rough times, to print by name or by club.
// "?by=club" groups them by club.
export default async function Page({ searchParams }: { searchParams: Promise<{ by?: string }> }) {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  // Organisers only: a check-in helper is told they cannot open it.
  await requireOrganiserPage();
  const { by } = await searchParams;
  const live = knownPlainAddress((await headers()).get("host"));
  return <FighterSchedulePrint data={await loadFighterSchedule(db)} by={by === "club" ? "club" : "name"} liveAddress={live ? `${live}/live` : null} />;
}
