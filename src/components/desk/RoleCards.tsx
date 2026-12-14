"use client";

// The role cards: one printed page each for the door and check-in
// volunteer, a ring scorekeeper and the desk organiser, with numbered steps
// in plain words and what to do when something goes wrong. On screen they
// are three cards with a Print button; printed, each is a page of black on
// white (the print look in src/app/globals.css).
import { ROLE_CARDS } from "@/lib/help-content";
import type { DeskData } from "@/lib/server/desk";
import { PageHeader } from "../ui/parts";
import { PrintButton } from "../ui/PrintButton";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";

export function RoleCards({ initial }: { initial: DeskData }) {
  const data = initial;
  return (
    <DeskShell page="help" crumb="Role cards" dayTitle={deskDayTitle(data)} eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} helper={data.helper}>
      <div className="print:hidden">
        <PageHeader
          title="Role cards"
          description="One page for each job on the day, to print and hand to the person doing it. Each prints on its own page."
          actions={<PrintButton label="Print the cards" />}
        />
      </div>
      <div className="flex flex-col gap-5">
        {ROLE_CARDS.map((card) => (
          <article key={card.id} className="role-card print-sheet rounded-2xl border border-line bg-panel p-5 shadow-card sm:p-6" data-role-card={card.id}>
            <p className="text-sm font-semibold uppercase tracking-label text-soft">{data.tournament.name}</p>
            <h2 className="mt-1 text-3xl font-bold">{card.title}</h2>
            <p className="mt-2 text-lg">{card.job}</p>
            <h3 className="mt-5 text-xl font-bold">What to do</h3>
            <ol className="mt-2 flex list-decimal flex-col gap-2 pl-6 text-lg">
              {card.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <h3 className="mt-5 text-xl font-bold">When something goes wrong</h3>
            <dl className="mt-2 flex flex-col gap-2 text-lg">
              {card.trouble.map((item) => (
                <div key={item.when}>
                  <dt className="font-semibold">{item.when}</dt>
                  <dd>{item.then}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
    </DeskShell>
  );
}
