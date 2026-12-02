import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SchedulePrint } from "@/components/desk/SchedulePrint";
import { getTournament } from "@/lib/server/auth";
import { organiserFromCookies } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { loadSchedule } from "@/lib/server/schedule";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Printable schedule" };

// The schedule as one clean sheet to print, save as a PDF or a picture.
export default async function Page() {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  const organiser = await organiserFromCookies();
  if (!organiser) redirect("/sign-in");
  return <SchedulePrint data={await loadSchedule(db)} />;
}
