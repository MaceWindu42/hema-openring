"use client";

// The fighter schedule, a few days before the event: everyone entered with
// each of their divisions, their pool and ring, and a rough window. By
// name (alphabetical, two columns on paper) or by club (each club on a
// page of its own, to hand to whoever brings that club). It prints black
// on white like the printable schedule.
import { APP_NAME } from "@/lib/app";
import type { FighterScheduleData } from "@/lib/server/schedule";
import { QrCode } from "../ui/QrCode";
import { Button, ButtonLink } from "../ui/parts";

const NOTE = "Times are a guess from the draw and can run early. Be at the ring 30 minutes before. On the day, the live page has the latest times.";

type Person = FighterScheduleData["people"][number];

function PersonBlock({ person, showClub }: { person: Person; showClub: boolean }) {
  return (
    <li className="break-inside-avoid py-2" data-fighter-sheet={person.id}>
      <p className="break-words text-lg font-bold leading-snug">
        {person.name}
        {showClub && person.club && <span className="font-normal text-[#3b4454]"> ({person.club})</span>}
      </p>
      {person.lines.length === 0 ? (
        <p className="text-base text-[#3b4454]">Nothing left to fight.</p>
      ) : (
        <ul className="text-base">
          {person.lines.map((line) => (
            <li key={line} className="break-words">
              {line}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function FighterSchedulePrint({ data, by, liveAddress = null }: { data: FighterScheduleData; by: "name" | "club"; liveAddress?: string | null }) {
  return (
    <div className="min-h-screen bg-[#e9ecf1] px-4 py-6 text-[#10131a] print:bg-white print:p-0" data-fighter-sheet-page={by}>
      <div className="mx-auto mb-4 flex max-w-[60rem] flex-wrap items-center gap-2 print:hidden">
        <ButtonLink small href="/desk/schedule">
          Back to the schedule
        </ButtonLink>
        <ButtonLink small href="/desk/schedule/fighters" variant={by === "name" ? "primary" : "secondary"} aria-current={by === "name" ? "page" : undefined}>
          By name
        </ButtonLink>
        <ButtonLink small href="/desk/schedule/fighters?by=club" variant={by === "club" ? "primary" : "secondary"} aria-current={by === "club" ? "page" : undefined}>
          By club
        </ButtonLink>
        <Button small icon="print" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
      </div>

      <article className="print-sheet mx-auto max-w-[60rem] rounded-2xl bg-white p-6 shadow-card sm:p-10 print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <header className="flex items-start gap-4 border-b-4 border-[#ffd60a] pb-4">
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-3xl font-black tracking-tight">{data.tournamentName}</h1>
            <p className="mt-1 text-xl font-semibold">Fighter schedule{by === "club" ? ", by club" : ""}</p>
            <p className="mt-1 text-base text-[#3b4454]">{NOTE}</p>
            {liveAddress && (
              <p className="mt-1 text-base" data-live-address>
                Live page, on the hall&apos;s Wi-Fi: <span className="break-all font-bold">{liveAddress}</span>
              </p>
            )}
          </div>
          {liveAddress && <QrCode text={liveAddress} className="h-28 w-28 shrink-0 print:h-[3cm] print:w-[3cm]" label={`QR code that opens ${liveAddress}`} />}
        </header>
        {!liveAddress && (
          <p className="mt-3 text-sm text-[#3b4454] print:hidden">
            The live page&apos;s address is left off: this server does not know its number yet. Open the desk at the number on the server&apos;s own
            screen (for example http://192.168.1.10:3400) and it is added here with its QR code.
          </p>
        )}
        {data.people.length === 0 ? (
          <p className="mt-6 text-lg">Nobody is entered yet.</p>
        ) : by === "name" ? (
          <ul className="mt-4 gap-8 divide-y divide-[#d5dae2] md:columns-2 print:columns-2 print:text-sm">
            {data.people.map((person) => (
              <PersonBlock key={person.id} person={person} showClub />
            ))}
          </ul>
        ) : (
          data.clubs.map((group, index) => (
            <section key={group.club} className={`mt-6 ${index > 0 ? "print:break-before-page" : ""}`} data-club-sheet={group.club}>
              <h2 className="border-b border-[#d5dae2] pb-1 text-2xl font-bold">
                {group.club} <span className="text-base font-normal text-[#3b4454]">{group.people.length === 1 ? "1 person" : `${group.people.length} people`}</span>
              </h2>
              <ul className="divide-y divide-[#d5dae2] md:columns-2 md:gap-8">
                {group.people.map((person) => (
                  <PersonBlock key={person.id} person={person} showClub={false} />
                ))}
              </ul>
            </section>
          ))
        )}
        <p className="mt-6 text-sm text-[#3b4454]">Made with {APP_NAME}.</p>
      </article>
    </div>
  );
}
