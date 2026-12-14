"use client";

// The rehearsal division's page (see src/lib/server/rehearsal.ts): how its
// practice match stands on each ring, the way to each ring's scorekeeper
// and scoreboard, and the button that removes the rehearsal. It takes the
// place of the usual division page: a rehearsal has no draw, no pools and
// no results.
import { deskBadges } from "@/lib/desk-today";
import { removeRehearsalConfirm } from "@/lib/guide";
import type { DeskData } from "@/lib/server/desk";
import { Badge, Button, ButtonLink, Card, EmptyState, PageHeader, type Tone } from "../ui/parts";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";
import { DeskNotice, useDesk } from "./use-desk";

type RingStatus = NonNullable<DeskData["rehearsal"]["division"]>["rings"][number]["status"];

const STATUS: Record<RingStatus, { tone: Tone; text: string }> = {
  waiting: { tone: "info", text: "Waiting to be scored" },
  "on now": { tone: "accent", text: "On now" },
  finished: { tone: "good", text: "Done" },
};

export function RehearsalPage({ initial }: { initial: DeskData }) {
  const { data, message, setMessage, busy, act } = useDesk(initial);
  const division = data.rehearsal.division;
  const done = division ? division.rings.filter((ring) => ring.status === "finished").length : 0;

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="divisions" crumb="Rehearsal" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader
        title={division?.name ?? "Rehearsal"}
        description="A practice match on every ring, with made-up fighters, so each ring station can be tried before the day. Only the ring itself and this desk see it: never the live page, the overview screens, the website link, the results or the report."
        actions={
          division ? (
            <Button variant="danger" disabled={busy} onClick={() => act({ action: "removeRehearsal" }, { confirm: removeRehearsalConfirm(division.onNow) })} data-remove-rehearsal>
              Remove the rehearsal
            </Button>
          ) : undefined
        }
      />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />

      {division ? (
        <>
          <Card
            title={`${done} of ${division.rings.length === 1 ? "1 ring" : `${division.rings.length} rings`} done`}
            description="At each ring, score the practice match the way it will be done on the day: the gear check when the event has one, the clock, the scoring and the result. The ring's screens show it as a rehearsal. Once every ring is done, the guide's Rehearsal step is done too: then remove the rehearsal. The guide remembers which rings rehearsed."
          >
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3" data-rehearsal-rings>
              {division.rings.map((ring) => (
                <li key={ring.number} className="flex flex-col gap-2 rounded-xl border border-line p-3" data-rehearsal-ring={ring.number} data-state={ring.status}>
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-lg font-bold">Ring {ring.number}</span>
                    <Badge tone={STATUS[ring.status].tone}>{STATUS[ring.status].text}</Badge>
                  </span>
                  <span className="break-words text-base">
                    {ring.red} <span className="text-soft">against</span> {ring.blue}
                  </span>
                  <span className="mt-auto grid grid-cols-2 gap-2">
                    <ButtonLink small href={`/ring/${ring.number}/score`} target="_blank" rel="noopener">
                      Scorekeeper
                    </ButtonLink>
                    <ButtonLink small href={`/ring/${ring.number}/board`} target="_blank" rel="noopener">
                      Scoreboard
                    </ButtonLink>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <p className="text-base text-soft">
            Removing the rehearsal deletes this division, its practice matches with their scores, and the practice fighters. Nothing real is touched. A practice match still being fought can be removed too: the confirm says which ring.
          </p>
        </>
      ) : (
        <EmptyState title="There is no rehearsal now" action={<ButtonLink href="/desk">Open Today</ButtonLink>}>
          The rehearsal was removed. Make a new one from the guide on Today, under Rehearsal, while the divisions have not started.
        </EmptyState>
      )}
    </DeskShell>
  );
}
