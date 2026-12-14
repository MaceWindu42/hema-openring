import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Planner } from "@/components/desk/Planner";
import { getTournament } from "@/lib/server/auth";
import { organiserFromCookies } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { loadPlanner } from "@/lib/server/planner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Day planner" };

// Every ring's list as a timeline, and the clash table. Needs the organiser
// sign-in, like the desk.
// "?day=<id>" plans another day than the one running.
export default async function PlannerPage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  const organiser = await organiserFromCookies();
  if (!organiser) redirect("/sign-in");
  const { day } = await searchParams;
  return <Planner initial={await loadPlanner(db, undefined, day)} organiser={organiser.name} />;
}
