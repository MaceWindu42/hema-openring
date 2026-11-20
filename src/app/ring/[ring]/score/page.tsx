// The scorekeeper page for a ring. Only for a device that has entered the
// event code and claimed this ring: anything else is sent to start-up.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Scorekeeper } from "@/components/scorekeeper/Scorekeeper";
import { deviceHasRing, getTournament } from "@/lib/server/auth";
import { deviceFromCookies } from "@/lib/server/auth-pages";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ ring: string }> }): Promise<Metadata> {
  return { title: `Ring ${(await params).ring} scorekeeper` };
}

export default async function ScorePage({ params }: { params: Promise<{ ring: string }> }) {
  const { ring } = await params;
  if (!/^[1-9][0-9]?$/.test(ring)) notFound();
  const ringNumber = Number(ring);
  const db = await getDb();
  const tournament = await getTournament(db);
  if (!tournament) redirect("/setup");
  if (ringNumber > tournament.ringCount) notFound();
  const device = await deviceFromCookies();
  if (!device) redirect(`/start?ring=${ringNumber}`);
  if (device.role !== "ring" || !(await deviceHasRing(db, device.id, ringNumber))) redirect("/start?change=1");
  return <Scorekeeper ringNumber={ringNumber} />;
}
