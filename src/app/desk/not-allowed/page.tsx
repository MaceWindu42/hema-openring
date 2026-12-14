import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NotAllowed } from "@/components/desk/NotAllowed";
import { getTournament } from "@/lib/server/auth";
import { requireDeskUserPage } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { eventLook } from "@/lib/server/looks";
import { ORGANISER_ROLE } from "@/lib/staff-roles";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Not for check-in helpers" };

// Where a check-in helper is sent from a desk page for organisers only.
export default async function NotAllowedPage() {
  const db = await getDb();
  const tournament = await getTournament(db);
  if (!tournament) redirect("/setup");
  const user = await requireDeskUserPage();
  // An organiser has nothing to see here.
  if (user.role === ORGANISER_ROLE) redirect("/desk");
  return <NotAllowed eventName={tournament.name} logo={eventLook(tournament).logo} name={user.name} />;
}
