// The overview screen is not built yet. This page holds its place so that a
// device can already be set as an overview screen, and says what to use
// until it exists.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { APP_NAME } from "@/lib/app";
import { getTournament } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Overview screen" };

export default async function OverviewPage() {
  const tournament = await getTournament(await getDb());
  if (!tournament) redirect("/setup");
  const rings = Array.from({ length: tournament.ringCount }, (_, index) => index + 1);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col justify-center gap-6 p-4 sm:p-8">
      <p className="text-lg font-semibold text-soft">{APP_NAME}</p>
      <h1 className="text-[clamp(2rem,6vw,5rem)] font-bold leading-tight">{tournament.name}</h1>
      <p className="text-[clamp(1.2rem,3vw,2.5rem)] font-bold text-accent">The overview screen is coming in a later version</p>
      <p className="max-w-3xl text-xl text-soft">
        It will show every ring at once. Until then, open one ring&apos;s scoreboard on this screen.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {rings.map((number) => (
          <Link key={number} href={`/ring/${number}/board`} className="btn min-h-20 text-2xl">
            Ring {number}
          </Link>
        ))}
      </div>
      <div>
        <Link href="/start?change=1" className="btn">
          Set this screen as something else
        </Link>
      </div>
    </main>
  );
}
