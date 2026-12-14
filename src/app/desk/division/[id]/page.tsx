import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { DivisionPage } from "@/components/desk/DivisionPage";
import { getTournament } from "@/lib/server/auth";
import { requireOrganiserPage } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";
import { loadDivisionView } from "@/lib/server/divisions";
import { HttpError } from "@/lib/server/http";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Division" };

// One division on the organiser's desk: its format, pools, bracket and
// placings. Needs the organiser sign-in, like the desk itself.
export default async function DivisionRoute({ params }: { params: Promise<{ id: string }> }) {
  const db = await getDb();
  if (!(await getTournament(db))) redirect("/setup");
  // Organisers only: a check-in helper is told they cannot open it.
  const organiser = await requireOrganiserPage();
  const { id } = await params;
  let view;
  try {
    view = await loadDivisionView(db, id, organiser.name);
  } catch (problem) {
    if (problem instanceof HttpError && problem.status === 404) notFound();
    throw problem;
  }
  return <DivisionPage initial={view} />;
}
