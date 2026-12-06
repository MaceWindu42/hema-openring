"use client";

// Settings, Event: the days of the event. A one-day event shows its date
// and "Add a day", and nothing else. With several days, each day can be
// renamed, re-dated, given the rings in use and when the hall closes, or
// removed while nothing has been fought on it; the running day can be
// changed; and gear can be checked again each day.
import { useState } from "react";
import { clockText, dateText, isDate, isTime } from "@/lib/event-days";
import type { DeskDay } from "@/lib/server/desk";
import { Badge, Button, Card, SaveRow } from "../ui/parts";
import { TimeField } from "../ui/TimeField";
import { RunningDay } from "./days";
import type { DeskSection } from "./use-desk";

export function EventDays({ data, act, busy }: DeskSection) {
  const days = data.days.list;
  const multi = days.length > 1;
  if (!multi) {
    return (
      <Card
        title="Days"
        description="A one-day event has one day. Add a day for an event over several days: each day then has its own divisions, check-in, rings and planner."
        data-event-days
      >
        <div className="flex flex-col gap-3">
          <OneDayDate day={days[0]} act={act} busy={busy} />
          <div>
            <Button disabled={busy} onClick={() => void act({ action: "addDay" })}>
              Add a day
            </Button>
          </div>
        </div>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-5" data-event-days>
      <RunningDay data={data} act={act} busy={busy} />
      <Card
        title={`Days (${days.length})`}
        description="Each day has its own divisions, check-in and rings. A day's date stays once matches have been fought on it."
        actions={
          days.length < 7 ? (
            <Button small disabled={busy} onClick={() => void act({ action: "addDay" })}>
              Add a day
            </Button>
          ) : undefined
        }
      >
        <ul className="flex flex-col gap-3">
          {days.map((day) => (
            <DayRow key={`${day.id}-${day.date}-${day.label}-${day.hallCloses}-${day.rings.join(",")}`} day={day} data={data} act={act} busy={busy} />
          ))}
        </ul>
      </Card>
      <Card title="Gear on each day" description="Whether a gear check passed on one day still counts on the next.">
        <label className="flex min-h-12 cursor-pointer items-start gap-3 text-base">
          <input
            type="checkbox"
            className="mt-1 h-6 w-6 shrink-0"
            checked={data.days.gearEachDay}
            disabled={busy}
            onChange={(event) => void act({ action: "setGearEachDay", on: event.target.checked })}
          />
          <span>
            <span className="font-semibold">Check gear again each day</span>
            <span className="block text-soft">
              Off: gear passed on Day 1 stays passed for the rest of the event. On: everyone&apos;s gear is checked again on each day they fight.
            </span>
          </span>
        </label>
      </Card>
    </div>
  );
}

function OneDayDate({ day, act, busy }: Pick<DeskSection, "act" | "busy"> & { day: DeskDay }) {
  const [date, setDate] = useState(day.date);
  return (
    <form
      className="flex flex-col gap-2 rounded-xl border border-line p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void act({ action: "updateDay", dayId: day.id, date });
      }}
    >
      <label className="label" htmlFor="oneDayDate">
        Date
      </label>
      <input id="oneDayDate" className="field max-w-xs" type="date" value={date} onChange={(event) => setDate(event.target.value)} disabled={day.played} required />
      <p className="hint">{day.played ? `${day.dateText}. Matches have been fought, so the date stays.` : isDate(date) ? dateText(date) : "Choose the date."}</p>
      {!day.played && <SaveRow changed={date !== day.date && isDate(date)} busy={busy} label="Save the date" onUndo={() => setDate(day.date)} />}
    </form>
  );
}

function DayRow({ day, data, act, busy }: DeskSection & { day: DeskDay }) {
  const ringCount = data.tournament.ringCount;
  const [label, setLabel] = useState(day.label);
  const [date, setDate] = useState(day.date);
  const [hallCloses, setHallCloses] = useState(day.hallCloses);
  const [rings, setRings] = useState<number[]>(day.allRings ? [] : day.rings);
  const every = rings.length === 0 || rings.length === ringCount;
  const changed = label !== day.label || date !== day.date || hallCloses !== day.hallCloses || (every ? !day.allRings : rings.join(",") !== day.rings.join(","));
  const valid = isDate(date) && (hallCloses === "" || isTime(hallCloses));
  const toggle = (number: number) => {
    const from = every ? Array.from({ length: ringCount }, (_, index) => index + 1) : rings;
    const next = from.includes(number) ? from.filter((item) => item !== number) : [...from, number].sort((a, b) => a - b);
    if (next.length > 0) setRings(next.length === ringCount ? [] : next);
  };
  return (
    <li className="rounded-xl border border-line p-4" data-day={day.id}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xl font-bold">{day.name}</h3>
        <span className="text-base text-soft">{day.dateText}</span>
        {day.id === data.days.currentId && <Badge tone="info">Running</Badge>}
        <span className="text-sm text-soft">{day.divisions === 1 ? "1 division" : `${day.divisions} divisions`}</span>
      </div>
      <form
        className="mt-3 grid gap-4 md:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          void act({ action: "updateDay", dayId: day.id, label, date, hallCloses, rings: every ? Array.from({ length: ringCount }, (_, index) => index + 1) : rings });
        }}
      >
        <div>
          <label className="label" htmlFor={`dayLabel-${day.id}`}>
            Name (optional)
          </label>
          <input id={`dayLabel-${day.id}`} className="field" value={label} maxLength={40} placeholder={`Day ${data.days.list.indexOf(day) + 1}`} onChange={(event) => setLabel(event.target.value)} />
          <p className="hint">Such as Saturday, or Finals.</p>
        </div>
        <div>
          <label className="label" htmlFor={`dayDate-${day.id}`}>
            Date
          </label>
          <input id={`dayDate-${day.id}`} className="field" type="date" value={date} disabled={day.played} onChange={(event) => setDate(event.target.value)} required />
          <p className="hint">{isDate(date) ? dateText(date) : "Choose the date."}{day.played ? " Matches have been fought on this day, so the date stays." : ""}</p>
        </div>
        <div>
          <label className="label" htmlFor={`dayCloses-${day.id}`}>
            Hall open until (optional)
          </label>
          <TimeField id={`dayCloses-${day.id}`} value={hallCloses} onChange={setHallCloses} />
          <p className="hint">Such as {clockText("18:00")}. The planner warns when the day&apos;s matches will not fit.</p>
        </div>
        <fieldset className="md:col-span-3">
          <legend className="label">Rings in use</legend>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={every} className={`btn btn-small ${every ? "btn-on" : ""}`} onClick={() => setRings([])}>
              Every ring
            </button>
            {Array.from({ length: ringCount }, (_, index) => index + 1).map((number) => {
              const on = every || rings.includes(number);
              return (
                <button key={number} type="button" aria-pressed={on} aria-label={`Ring ${number}`} className={`btn btn-small min-w-12 px-2 ${on ? "btn-on" : "text-soft"}`} onClick={() => toggle(number)}>
                  {number}
                </button>
              );
            })}
          </div>
          <p className="hint">{every ? `All ${ringCount} rings.` : `${rings.length} of ${ringCount} rings: ${rings.join(", ")}.`} The planner plans the day on these rings.</p>
        </fieldset>
        <div className="flex flex-wrap gap-2 md:col-span-3">
          <SaveRow
            changed={changed && valid}
            busy={busy}
            label={`Save ${day.name}`}
            onUndo={() => {
              setLabel(day.label);
              setDate(day.date);
              setHallCloses(day.hallCloses);
              setRings(day.allRings ? [] : day.rings);
            }}
          />
          {day.canRemove && !day.played && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() =>
                void act(
                  { action: "removeDay", dayId: day.id },
                  { confirm: `Remove ${day.name} (${day.dateText})? Its divisions move to the first day, and check-ins made for it are forgotten.` },
                )
              }
            >
              Remove {day.name}
            </Button>
          )}
        </div>
      </form>
    </li>
  );
}
