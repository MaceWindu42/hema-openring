// Shared by the desk's pages: the event must be set up and the organiser
// signed in, then the desk's whole picture is loaded. Organisers only,
// unless the page asks for helpers too (Today and Help).
import { redirect } from "next/navigation";
import { getTournament } from "@/lib/server/auth";
import { requireDeskUserPage, requireOrganiserPage } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { type DeskData } from "@/lib/server/desk";
import { loadDeskDataFor } from "@/lib/server/desk-access";

export async function deskPageData({ helpers = false }: { helpers?: boolean } = {}): Promise<DeskData> {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  const user = helpers ? await requireDeskUserPage() : await requireOrganiserPage();
  return loadDeskDataFor(db, user);
}
