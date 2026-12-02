import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FighterSchedulePrint } from "@/components/desk/FighterSchedulePrint";
import { getTournament } from "@/lib/server/auth";
import { organiserFromCookies } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { loadFighterSchedule } from "@/lib/server/schedule";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fighter schedule" };

// Everyone's own rough times, to print by name or by club.
// "?by=club" groups them by club.
export default async function Page({ searchParams }: { searchParams: Promise<{ by?: string }> }) {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  const organiser = await organiserFromCookies();
  if (!organiser) redirect("/sign-in");
  const { by } = await searchParams;
  return <FighterSchedulePrint data={await loadFighterSchedule(db)} by={by === "club" ? "club" : "name"} />;
}
