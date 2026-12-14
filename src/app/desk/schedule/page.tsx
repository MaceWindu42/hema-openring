import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SchedulePage } from "@/components/desk/SchedulePage";
import { getTournament } from "@/lib/server/auth";
import { requireOrganiserPage } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { loadSchedule } from "@/lib/server/schedule";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Schedule" };

// Each division's rough times, made weeks ahead, and the ways to share
// them. Needs the organiser sign-in, like the desk.
export default async function Page() {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  // Organisers only: a check-in helper is told they cannot open it.
  const organiser = await requireOrganiserPage();
  return <SchedulePage initial={await loadSchedule(db)} organiser={organiser.name} />;
}
