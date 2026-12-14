// The front page: a signpost to every screen. A server that has not been set
// up yet goes straight to the setup page.
import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandLine } from "@/components/OpenRingMark";
import { APP_NAME } from "@/lib/app";
import { getTournament } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export default async function Home() {
  const tournament = await getTournament(await getDb());
  if (!tournament) redirect("/setup");
  const rings = Array.from({ length: tournament.ringCount }, (_, index) => index + 1);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 sm:p-8">
      <div>
        <BrandLine name={APP_NAME} big />
        <h1 className="mt-4 break-words text-3xl font-bold tracking-tight sm:text-4xl">{tournament.name}</h1>
      </div>

      {/* Most people who open this on a phone are watching: the live page
          comes first there. On a bigger screen it sits with the scoreboards. */}
      <Link href="/live" className="card block border-accent hover:border-soft sm:hidden" data-live-first>
        <h2 className="text-2xl font-bold">Live page for phones</h2>
        <p className="mt-2 text-base text-soft">What is on each ring now, what is next, results, brackets and the fighters you follow.</p>
      </Link>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/start" className="card block hover:border-soft">
          <h2 className="text-2xl font-bold">Ring screen start-up</h2>
          <p className="mt-2 text-base text-soft">For a ring&apos;s touchscreen. Enter the event code, then pick the ring.</p>
        </Link>
        <Link href="/desk" className="card block hover:border-soft">
          <h2 className="text-2xl font-bold">Organiser desk</h2>
          <p className="mt-2 text-base text-soft">Fighters, matches, rule sets, ring screens and backups. Needs the organiser sign-in.</p>
        </Link>
      </div>

      <section className="card">
        <h2 className="text-2xl font-bold">Scoreboards</h2>
        <p className="mt-2 text-base text-soft">Anyone on the network can watch these. They cannot change a score.</p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {rings.map((number) => (
            <Link key={number} href={`/ring/${number}/board`} className="btn min-h-16 text-xl">
              Ring {number}
            </Link>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Link href="/overview" className="btn min-h-16 text-lg">
            Overview screen: every ring at once
          </Link>
          <Link href="/live" className="btn hidden min-h-16 text-lg sm:inline-flex">
            Live page for phones
          </Link>
        </div>
      </section>
    </main>
  );
}
