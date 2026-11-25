"use client";

// Divisions: each division with how far it has got, opening its own page
// where everything about it is set and run, and adding a division.
//
// On an event of several days the divisions are grouped by day, and each
// says its day, its planned start and, for pools then a bracket, the day
// of its bracket.
import { useState } from "react";
import { shortDateText } from "@/lib/event-days";
import { deskBadges } from "@/lib/desk-today";
import { gearAtRingLabel } from "@/lib/gear-at-ring";
import type { DeskData } from "@/lib/server/desk";
import { DEFAULT_FORMAT, FORMATS } from "@/lib/tournament/formats";
import { MenuItem, MoreMenu } from "../ui/menus";
import { Badge, Button, ButtonLink, Card, EmptyState, HowThisWorks, PageHeader, ProgressBar } from "../ui/parts";
import { TimeField } from "../ui/TimeField";
import { DeskShell } from "./DeskShell";
import { deskDayTitle } from "./days";
import { divisionTone } from "./TodayPage";
import { DeskNotice, useDesk, type DeskSection } from "./use-desk";

export function DivisionsPage({ initial }: { initial: DeskData }) {
  const { data, message, setMessage, busy, act } = useDesk(initial);
  const [adding, setAdding] = useState(false);
  const multi = data.days.list.length > 1;
  // One group per day, in date order, on an event of several days.
  const groups = multi
    ? data.days.list.map((day) => ({ id: day.id, title: `${day.name}, ${day.dateText}`, divisions: data.divisions.filter((division) => division.dayId === day.id) }))
    : [{ id: "all", title: "", divisions: data.divisions }];

  return (
    <DeskShell dayTitle={deskDayTitle(data)} page="divisions" eventName={data.tournament.name} logo={data.tournament.logo} organiser={data.organiser} badges={deskBadges(data)}>
      <PageHeader
        title="Divisions"
        description="A division is one competition within the event, such as open longsword. Open one to set it up and run it."
        actions={
          <Button variant={adding ? "secondary" : "primary"} aria-expanded={adding} onClick={() => setAdding((now) => !now)}>
            {adding ? "Close" : "Add a division"}
          </Button>
        }
      />
      <DeskNotice message={message} onClose={() => setMessage(null)} busy={busy} />
      {adding && <AddDivision data={data} act={act} busy={busy} onDone={() => setAdding(false)} />}

      {data.divisions.length === 0 ? (
        <EmptyState title="No divisions yet" action={<Button onClick={() => setAdding(true)}>Add a division</Button>} />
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
                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <Count label="Entered" value={division.checkIn.entered} />
                  <Count label="Checked in" value={division.checkIn.checkedIn} />
                  <Count label="Gear passed" value={division.checkIn.gearPassed} />
                </dl>
                {division.stageMatches > 0 && (
                  <div className="mt-3">
                    <p className="text-sm text-soft">
                      Matches finished: {division.stageFinished} of {division.stageMatches}
                    </p>
                    <ProgressBar done={division.stageFinished} total={division.stageMatches} label={`${division.name} matches finished`} />
                  </div>
                )}
                <p className="mt-3 text-sm text-soft" data-check-in-counts={division.id}>
                  {division.ruleSetName}. Gear at the ring: {gearAtRingLabel(division.gearAtRing).toLowerCase()}.
                </p>
                {multi && <DivisionDay key={`${division.dayId}-${division.bracketDayId}-${division.startTime}`} division={division} data={data} act={act} busy={busy} />}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <ButtonLink href={`/desk/division/${division.id}`} data-division-link={division.id}>
                    Open the division
                  </ButtonLink>
                  <ButtonLink small href={`/desk/check-in?division=${division.id}`}>
                    Its check-in
                  </ButtonLink>
                  {division.matches === 0 && (
                    <MoreMenu label={`More for ${division.name}`} disabled={busy}>
                      {(close) => (
                        <MenuItem
                          danger
                          onSelect={() => {
                            close();
                            void act({ action: "removeDivision", eventId: division.id }, { confirm: `Remove the division ${division.name}?` });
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

      <HowThisWorks>
        <p>
          Each division has a rule set, a format (pools, elimination, or both), and how much the scorekeeper enters for a hit. Those, the gear
          checklist and whether gear is checked again at the ring are set on the division&apos;s own page, where its pools are drawn and its bracket
          is run.
        </p>
        <p>A division with matches cannot be removed.</p>
        {multi && (
          <p>
            Each division is fought on one day, from its planned start. A division with pools and then a bracket can have its bracket on a later
            day. The rings only offer the running day&apos;s matches, so the day of a division&apos;s pools or bracket stays once they have been fought.
          </p>
        )}
      </HowThisWorks>
    </DeskShell>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-raised p-2">
      <dt className="text-sm text-soft">{label}</dt>
      <dd className="digits text-2xl font-bold">{value}</dd>
    </div>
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
  const summary = `${splits ? "Pools on " : ""}${nameOf(division.dayId)}${division.startTime ? `, from ${division.startTime}` : ""}.${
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
      <p className="hint -mt-1">The planned start is optional, on the 24-hour clock, such as 09:30.</p>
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

function AddDivision({ data, act, busy, onDone }: DeskSection & { onDone: () => void }) {
  const [name, setName] = useState("");
  const [dayId, setDayId] = useState(data.days.currentId);
  const [ruleSetId, setRuleSetId] = useState("");
  const [format, setFormat] = useState<string>(DEFAULT_FORMAT);
  const chosen = ruleSetId || data.ruleSets[0]?.id || "";
  return (
    <Card title="Add a division" description="The rest is set on its own page once it is made.">
      <form
        className="grid gap-4 sm:grid-cols-2 sm:items-start"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await act({ action: "addDivision", name, ruleSetId: chosen, format, ...(data.days.list.length > 1 ? { dayId } : {}) })) {
            setName("");
            onDone();
          }
        }}
      >
        <div>
          <label className="label" htmlFor="divisionName">
            Name
          </label>
          <input id="divisionName" className="field" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required />
        </div>
        <div>
          <label className="label" htmlFor="divisionRules">
            Rule set
          </label>
          <select id="divisionRules" className="field" value={chosen} onChange={(event) => setRuleSetId(event.target.value)}>
            {data.ruleSets.map((rules) => (
              <option key={rules.id} value={rules.id}>
                {rules.name} (version {rules.version})
              </option>
            ))}
          </select>
        </div>
        {data.days.list.length > 1 && (
          <div className="sm:col-span-2">
            <label className="label" htmlFor="divisionDay">
              Day
            </label>
            <select id="divisionDay" className="field" value={dayId} onChange={(event) => setDayId(event.target.value)}>
              {data.days.list.map((day) => (
                <option key={day.id} value={day.id}>
                  {day.name}, {shortDateText(day.date)}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="sm:col-span-2">
          <label className="label" htmlFor="divisionFormat">
            Format
          </label>
          <select id="divisionFormat" className="field" value={format} onChange={(event) => setFormat(event.target.value)}>
            {FORMATS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <p className="hint">{FORMATS.find((item) => item.id === format)?.description}</p>
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" variant="primary" disabled={busy || !name.trim()}>
            Add the division
          </Button>
        </div>
      </form>
    </Card>
  );
}
