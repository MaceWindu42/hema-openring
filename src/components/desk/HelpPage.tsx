"use client";

// Help: first "What do you want to do?", each answer a link to the place
// that does it. Then how a tournament runs, stage by stage, who does each and
// where; the guides, read on this server; and a few words explained.
import { GUIDES, guideHref } from "@/lib/app";
import { STAGES, TASKS, WHO, WORDS, type Who } from "@/lib/help-content";
import type { DeskData } from "@/lib/server/desk";
import { helperMayOpen } from "@/lib/staff-roles";
import { Icon, type IconName } from "../ui/icons";
import { ButtonLink, Card, PageHeader } from "../ui/parts";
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
  // A check-in helper is only offered what they can open.
  const tasks = TASKS.filter((task) => !data.helper || helperMayOpen(task.href));
  return (
    <DeskShell page="help" dayTitle={deskDayTitle(data)} eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} helper={data.helper}>
      <PageHeader
        title="Help"
        description="Pick what you want to do. Further down: how an event runs, the guides and a few words explained."
        actions={
          <ButtonLink variant="primary" icon="print" href="/desk/help/cards" data-role-cards-link>
            Print the role cards
          </ButtonLink>
        }
      />

      <Card title="What do you want to do?">
        <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3" data-help-tasks>
          {tasks.map((task) => (
            <li key={task.title}>
              <a href={task.href} className="flex h-full min-h-16 flex-col justify-center rounded-xl border border-line px-4 py-2 hover:border-soft">
                <span className="text-lg font-semibold">{task.title}</span>
                <span className="text-sm text-soft">{task.what}</span>
              </a>
            </li>
          ))}
        </ul>
      </Card>

      <h2 className="text-2xl font-bold">How a tournament runs</h2>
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
              <h3 className="text-xl font-bold">{stage.title}</h3>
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

      <Card title="The guides" description="Step by step, on this server, so they work with no internet.">
        <ul className="grid gap-x-6 md:grid-cols-2" data-help-guides>
          {GUIDES.map((guide) => (
            <li key={guide.slug}>
              <a href={guideHref(guide.file)} className="flex min-h-12 items-center underline underline-offset-4 hover:text-white">
                {guide.title}
              </a>
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <ButtonLink small icon="print" href="/desk/help/cards">
            Role cards to print
          </ButtonLink>
        </div>
      </Card>

      <Card title="Words used here">
        <dl className="grid gap-x-6 gap-y-3 md:grid-cols-2" data-help-words>
          {WORDS.map((item) => (
            <div key={item.word}>
              <dt className="font-semibold">{item.word}</dt>
              <dd className="text-soft">{item.means}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </DeskShell>
  );
}
