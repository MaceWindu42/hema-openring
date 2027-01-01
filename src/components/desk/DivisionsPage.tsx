"use client";

// Divisions: each division with how far it has got, opening its own page
// where everything about it is set and run, and adding a division.
//
// On an event of several days the divisions are grouped by day, and each
// says its day, its planned start and, for pools then a bracket, the day
// of its bracket.
import { useState } from "react";
import { clockText, shortDateText } from "@/lib/event-days";
import { deskBadges } from "@/lib/desk-today";
import { checkInPage, currentStep, divisionSteps } from "@/lib/division-steps";
import { deskDivisionFacts } from "@/lib/guide";
import type { DeskData } from "@/lib/server/desk";
import { MenuItem, MoreMenu } from "../ui/menus";
import { Badge, Button, ButtonLink, Card, EmptyState, PageHeader, ProgressBar } from "../ui/parts";
import { TimeField } from "../ui/TimeField";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";
import { divisionTone } from "./TodayPage";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";

export function DivisionsPage({ initial }: { initial: DeskData }) {
  const { data, message, setMessage, busy, act } = useDesk(initial);
  const multi = data.days.list.length > 1;
  // The empty division a new event is given is not one the organiser added.
  const starter = data.divisions.find((division) => division.placeholder) ?? null;
  const divisions = data.divisions.filter((division) => !division.placeholder);
  // One group per day, in date order, on an event of several days.
  const groups = multi
    ? data.days.list.map((day) => ({ id: day.id, title: `${day.name}, ${day.dateText}`, divisions: divisions.filter((division) => division.dayId === day.id) }))
    : [{ id: "all", title: "", divisions }];

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="divisions" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader
        title="Divisions"
        description="A division is one competition in the event, such as open longsword."
        actions={
          // With none yet, the button is in the middle of the page instead.
          divisions.length > 0 && (
            <ButtonLink variant="primary" icon="divisions" href="/desk/divisions/new" data-add-division>
              Add a division
            </ButtonLink>
          )
        }
      />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />

      {divisions.length === 0 ? (
        <EmptyState
          title="You have not added a division yet"
          icon="divisions"
          action={
            <>
              <ButtonLink variant="primary" href="/desk/divisions/new" data-add-division>
                Add a division
              </ButtonLink>
              {starter && (
                <ButtonLink variant="quiet" small href={`/desk/division/${starter.id}#now`} data-division-link={starter.id}>
                  Use the starter division &quot;{starter.name}&quot; as it is
                </ButtonLink>
              )}
            </>
          }
        >
          A few questions set one up.
        </EmptyState>
      ) : (
        groups.map((group) => (
        <section key={group.id} className="flex flex-col gap-3" aria-label={group.title || "Divisions"} data-day-group={group.id}>
          {group.title && (
            <h2 className="text-2xl font-bold">
              {group.title} <span className="text-base font-normal text-soft">{group.divisions.length === 1 ? "1 division" : `${group.divisions.length} divisions`}</span>
            </h2>
          )}
          {group.divisions.length === 0 && <p className="text-base text-soft">No division is fought on this day yet. Choose this day for one below its name.</p>}
        <ul className="grid gap-3 lg:grid-cols-2" data-divisions>
          {group.divisions.map((division) => (
            <li key={division.id}>
              <Card className="h-full" data-division={division.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="break-words text-xl font-bold">{division.name}</h2>
                    <p className="text-base text-soft">{division.format}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {division.isDemo && <Badge>Made up</Badge>}
                    <Badge tone={divisionTone(division.progress)}>{division.progress}</Badge>
                  </div>
                </div>
                <p className="mt-2 text-base text-soft" data-check-in-counts={division.id}>
                  {division.checkIn.entered} entered, {division.checkIn.checkedIn} checked in, {division.checkIn.gearPassed} gear passed.
                </p>
                {division.stageMatches > 0 && (
                  <div className="mt-3">
                    <p className="text-sm text-soft">
                      Matches finished: {division.stageFinished} of {division.stageMatches}
                    </p>
                    <ProgressBar done={division.stageFinished} total={division.stageMatches} label={`${division.name} matches finished`} />
                  </div>
                )}
                {multi && <DivisionDay key={`${division.dayId}-${division.bracketDayId}-${division.startTime}`} division={division} data={data} act={act} busy={busy} />}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <NextAction division={division} />
                  {division.matches === 0 && (
                    <MoreMenu label={`More for ${division.name}`} disabled={busy}>
                      {(close) => (
                        <MenuItem
                          danger
                          onSelect={() => {
                            close();
                            void act({ action: "removeDivision", eventId: division.id }, { confirm: removeQuestion(division) });
                          }}
                        >
                          Remove the division
                        </MenuItem>
                      )}
                    </MoreMenu>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
        </section>
        ))
      )}

      {divisions.length > 0 && starter && (
        <p className="text-base text-soft" data-starter-division>
          The starter division &quot;{starter.name}&quot; is empty and not shown above.{" "}
          <a className="inline-flex min-h-12 items-center underline" href={`/desk/division/${starter.id}#now`} data-division-link={starter.id}>
            Use it
          </a>{" "}
          <Button small variant="quiet" disabled={busy} onClick={() => act({ action: "removeDivision", eventId: starter.id }, { confirm: removeQuestion(starter) })}>
            Remove it
          </Button>
        </p>
      )}
    </DeskShell>
  );
}

// The division's next step as one instruction and one button to do it.
function NextAction({ division }: { division: DeskData["divisions"][number] }) {
  const facts = deskDivisionFacts(division);
  const step = currentStep(divisionSteps(facts));
  const href = step?.id === "checkIn" ? checkInPage(division.id) : `/desk/division/${division.id}${step ? "#now" : "#results"}`;
  return (
    <>
      <p className="w-full text-sm font-semibold text-soft">{step ? "Next step" : "Finished"}</p>
      <ButtonLink variant="primary" href={href} data-division-link={division.id} data-next-step={step?.id ?? "done"}>
        {step ? step.label : "See the results"}
      </ButtonLink>
    </>
  );
}

// A division's day, planned start and, for pools then a bracket, the day
// of its bracket: one line of text, with a button that opens the form, so
// the cards stay short.
function DivisionDay({ division, data, act, busy }: DeskSection & { division: DeskData["divisions"][number] }) {
  const [editing, setEditing] = useState(false);
  const [dayId, setDayId] = useState(division.dayId);
  const [startTime, setStartTime] = useState(division.startTime);
  const [bracketDayId, setBracketDayId] = useState(division.bracketDayId);
  const days = data.days.list;
  const splits = division.run.pooled && division.run.bracketed;
  const later = days.slice(Math.max(0, days.findIndex((day) => day.id === dayId)));
  const bracket = later.some((day) => day.id === bracketDayId) ? bracketDayId : dayId;
  const changed = dayId !== division.dayId || startTime !== division.startTime || (splits && bracket !== division.bracketDayId);
  const nameOf = (id: string) => days.find((day) => day.id === id)?.name ?? "No day";
  const summary = `${splits ? "Pools on " : ""}${nameOf(division.dayId)}${division.startTime ? `, from ${clockText(division.startTime)}` : ""}.${
    splits && division.bracketDayId !== division.dayId ? ` Bracket on ${nameOf(division.bracketDayId)}.` : ""
  }`;
  if (!editing) {
    return (
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2" data-division-day={division.id}>
        <p className="text-base">{summary}</p>
        <Button small onClick={() => setEditing(true)}>
          Edit day
        </Button>
      </div>
    );
  }
  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-xl border border-line p-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await act({ action: "setDivisionDay", eventId: division.id, dayId, startTime, ...(splits ? { bracketDayId: bracket === dayId ? null : bracket } : {}) })) setEditing(false);
      }}
      data-division-day={division.id}
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem]">
        <div className="min-w-0">
          <label className="label" htmlFor={`day-${division.id}`}>
            {splits ? "Pools on" : "Day"}
          </label>
          <select id={`day-${division.id}`} className="field" value={dayId} onChange={(event) => setDayId(event.target.value)}>
            {days.map((day) => (
              <option key={day.id} value={day.id}>
                {day.name}, {shortDateText(day.date)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor={`start-${division.id}`}>
            Planned start
          </label>
          <TimeField id={`start-${division.id}`} value={startTime} onChange={setStartTime} />
        </div>
      </div>
      <p className="hint -mt-1">The planned start is optional, such as {clockText("09:30")}.</p>
      {splits && (
        <div>
          <label className="label" htmlFor={`bracketDay-${division.id}`}>
            Bracket on
          </label>
          <select id={`bracketDay-${division.id}`} className="field" value={bracket} onChange={(event) => setBracketDayId(event.target.value)}>
            {later.map((day) => (
              <option key={day.id} value={day.id}>
                {day.id === dayId ? "The same day" : `${day.name}, ${shortDateText(day.date)}`}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button small type="submit" variant="primary" disabled={busy || !changed}>
          Save the day
        </Button>
        <Button small onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// What removing a division takes with it, asked before it goes. Only a
// division with no matches can be removed, so it is its entries and any
// pools drawn.
export function removeQuestion(division: Pick<DeskData["divisions"][number], "name" | "fighters" | "started">): string {
  const entries =
    division.fighters === 0
      ? "Nobody is entered in it"
      : `Its ${division.fighters === 1 ? "1 entry goes" : `${division.fighters} entries go`} with it (the ${division.fighters === 1 ? "person stays" : "people stay"} on the Fighters list)`;
  const pools = division.started ? ", and so do its drawn pools" : "";
  return `Remove the division ${division.name}? ${entries}${pools}. It has no matches. This cannot be undone.`;
}
