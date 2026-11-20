import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Desk } from "@/components/desk/Desk";
import { getTournament } from "@/lib/server/auth";
import { organiserFromCookies } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { loadDeskData } from "@/lib/server/desk";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Organiser desk" };

export default async function DeskPage() {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  const organiser = await organiserFromCookies();
  if (!organiser) redirect("/sign-in");
  return <Desk initial={await loadDeskData(db, organiser.name)} />;
}
