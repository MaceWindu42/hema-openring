import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckIn } from "@/components/desk/CheckIn";
import { getTournament } from "@/lib/server/auth";
import { organiserFromCookies } from "@/lib/server/auth-pages";
import { loadCheckIn } from "@/lib/server/check-in";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Check-in and gear" };

// The check-in desk at the door. Needs the organiser sign-in, like the desk.
export default async function CheckInPage() {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  const organiser = await organiserFromCookies();
  if (!organiser) redirect("/sign-in");
  return <CheckIn initial={await loadCheckIn(db)} />;
}
