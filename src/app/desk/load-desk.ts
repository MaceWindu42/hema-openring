// Shared by the desk's pages: the event must be set up and the organiser
// signed in, then the desk's whole picture is loaded.
import { redirect } from "next/navigation";
import { getTournament } from "@/lib/server/auth";
import { organiserFromCookies } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { loadDeskData, type DeskData } from "@/lib/server/desk";

export async function deskPageData(): Promise<DeskData> {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  const organiser = await organiserFromCookies();
  if (!organiser) redirect("/sign-in");
  return loadDeskData(db, organiser.name);
}
