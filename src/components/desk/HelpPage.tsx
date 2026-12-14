"use client";

// Help: how a tournament runs, on one screen. A simple picture of the flow
// (set up, people, schedule, check-in, pools, bracket, results), and for each stage
// who does it and where in OpenRing. Links to the printable role cards and
// the longer guides.
import { STAGES, WHO, type Who } from "@/lib/help-content";
import type { DeskData } from "@/lib/server/desk";
import { Icon, type IconName } from "../ui/icons";
import { ButtonLink, Card, GuideLink, PageHeader } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";

const STAGE_ICON: Record<string, IconName> = {
  setup: "divisions",
  people: "fighters",
  schedule: "schedule",
  checkIn: "checkIn",
  pools: "matches",
  bracket: "bracket",
  results: "winner",
};

const WHO_ICON: Record<Who, IconName> = { desk: "screen", door: "checkIn", ring: "rings" };

export function HelpPage({ initial }: { initial: DeskData }) {
  const data = initial;
  return (
    <DeskShell page="help" dayTitle={deskDayTitle(data)} eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} helper={data.helper}>
      <PageHeader
        title="How a tournament runs"
        description="The whole event on one page: what happens, in order, who does it and where. Use it to explain OpenRing to a new helper."
        actions={
          <ButtonLink variant="primary" icon="print" href="/desk/help/cards" data-role-cards-link>
            Print the role cards
          </ButtonLink>
        }
      />

      {/* The flow at a glance, then each stage in a card. */}
      <ol className="flex flex-wrap items-center gap-1" aria-label="The flow, in order" data-flow-strip>
        {STAGES.map((stage, index) => (
          <li key={stage.id} className="flex items-center gap-1">
            <a href={`#stage-${stage.id}`} className="inline-flex min-h-12 items-center gap-1.5 rounded-full border border-line bg-panel px-3 text-base font-semibold hover:border-soft">
              <span className="digits text-soft">{index + 1}</span>
              <Icon name={STAGE_ICON[stage.id] ?? "info"} className="h-4 w-4 text-soft" />
              {stage.title}
            </a>
            {index < STAGES.length - 1 && <Icon name="start" className="h-4 w-4 text-soft" />}
          </li>
        ))}
      </ol>

      <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" aria-label="The stages of an event" data-flow>
        {STAGES.map((stage, index) => (
          <li key={stage.id} id={`stage-${stage.id}`} className="relative flex min-w-0 flex-col gap-2 rounded-2xl border border-line bg-panel p-4 shadow-card" data-stage={stage.id}>
            <div className="flex items-center gap-2">
              <span className="digits grid h-8 w-8 shrink-0 place-items-center rounded-full bg-raised text-sm font-bold" aria-hidden="true">
                {index + 1}
              </span>
              <Icon name={STAGE_ICON[stage.id] ?? "info"} className="h-5 w-5 text-soft" />
              <h2 className="text-xl font-bold">{stage.title}</h2>
            </div>
            <p className="text-base text-soft">{stage.what}</p>
            <ul className="flex flex-col gap-1" aria-label="Who">
              {stage.who.map((who) => (
                <li key={who} className="flex items-center gap-2 text-base font-semibold">
                  <Icon name={WHO_ICON[who]} className="h-4 w-4 text-info" />
                  {WHO[who].label}
                </li>
              ))}
            </ul>
            <p className="mt-auto flex flex-wrap gap-x-3 text-base">
              {stage.where.map((place) => (
                <a key={place.href} href={place.href} className="inline-flex min-h-12 items-center underline underline-offset-4 hover:text-white">
                  {place.label}
                </a>
              ))}
            </p>
            {index < STAGES.length - 1 && (
              <span className="pointer-events-none absolute -bottom-3 left-1/2 hidden -translate-x-1/2 text-soft max-md:block" aria-hidden="true">
                <Icon name="start" className="h-4 w-4 rotate-90" />
              </span>
            )}
          </li>
        ))}
      </ol>

      <div className="grid gap-5 lg:grid-cols-3">
        {(["desk", "door", "ring"] as Who[]).map((who) => (
          <Card key={who} title={WHO[who].label} description={`On ${WHO[who].where}.`}>
            <p className="text-base">
              {who === "desk"
                ? "Follows the Next step card on Today. Each division's page shows its own steps, one main button at a time."
                : who === "door"
                  ? "Uses Check-in: one tap to check a person in, then Passed or Needs fixing for their gear."
                  : "Uses the scorekeeper screen: start the clock, tap who scored and what the referee called, confirm the result."}
            </p>
          </Card>
        ))}
      </div>

      <Card title="Read more" description="Step by step for a first event, and every page in detail.">
        <div className="flex flex-wrap gap-2">
          <GuideLink page="FIRST-TOURNAMENT.md">Running your first tournament</GuideLink>
          <GuideLink page="USER-GUIDE.md">The user guide</GuideLink>
          <ButtonLink small icon="print" href="/desk/help/cards">
            Role cards to print
          </ButtonLink>
        </div>
      </Card>
    </DeskShell>
  );
}
