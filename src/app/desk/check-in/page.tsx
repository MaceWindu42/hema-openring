import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckIn } from "@/components/desk/CheckIn";
import { getTournament } from "@/lib/server/auth";
import { requireDeskUserPage } from "@/lib/server/auth-pages";
import { loadCheckIn } from "@/lib/server/check-in";
import { getDb } from "@/lib/server/db";
import { ORGANISER_ROLE } from "@/lib/staff-roles";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Check-in" };

// The check-in desk at the door. Needs the organiser sign-in or a check-in
// helper's. "?show=gearToCheck" and "?division=<id>" open it already
// filtered, and "?day=<id>" on another day than the one running.
export default async function CheckInPage({ searchParams }: { searchParams: Promise<{ show?: string; division?: string; day?: string }> }) {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  const user = await requireDeskUserPage();
  const { show, division, day } = await searchParams;
  return <CheckIn initial={await loadCheckIn(db, undefined, day)} show={show} division={division} organiser={user.name} helper={user.role !== ORGANISER_ROLE} />;
}
