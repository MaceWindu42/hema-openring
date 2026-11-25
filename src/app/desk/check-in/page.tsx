import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckIn } from "@/components/desk/CheckIn";
import { getTournament } from "@/lib/server/auth";
import { organiserFromCookies } from "@/lib/server/auth-pages";
import { loadCheckIn } from "@/lib/server/check-in";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Check-in" };

// The check-in desk at the door. Needs the organiser sign-in, like the desk.
// "?show=gearToCheck" and "?division=<id>" open it already filtered.
export default async function CheckInPage({ searchParams }: { searchParams: Promise<{ show?: string; division?: string }> }) {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  const organiser = await organiserFromCookies();
  if (!organiser) redirect("/sign-in");
  const { show, division } = await searchParams;
  return <CheckIn initial={await loadCheckIn(db)} show={show} division={division} />;
}
