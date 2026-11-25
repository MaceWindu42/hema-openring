"use client";

// The gear check round at the ring: before the ring's first match in a
// division that checks gear at the ring, everyone due to fight here is
// checked once, in any order. In a division that checks the sticker, one
// tap per fighter: "Sticker seen" or "No sticker". In a division that runs
// the full check, the checklist with "Gear passed" or "Gear failed". A
// match can start as soon as both of its fighters are checked, so the ring
// does not have to finish the list first. A fighter who fails is sent to
// the gear table: their matches wait and the desk is told.
//
// Each tap is an entry in that fighter's first waiting match, sent through
// the offline queue like a scored hit, so it works with no connection.
import { useState } from "react";
import type { GearRoundView } from "@/lib/ring-view";
import type { Side } from "@/lib/scoring/score";
import { Icon } from "../ui/icons";
import { Disclosure } from "../ui/parts";
import type { NewEntry } from "./use-ring";

type Person = GearRoundView["people"][number];

export function gearRoundCounts(round: readonly GearRoundView[]): { toCheck: number; checked: number; total: number } {
  let toCheck = 0;
  let checked = 0;
  let total = 0;
  for (const division of round) {
    for (const person of division.people) {
      total += 1;
      if (person.state === "confirm") toCheck += 1;
      if (person.state === "done") checked += 1;
    }
  }
  return { toCheck, checked, total };
}

// One line while the list is folded away: how far the round has got.
export function GearRoundBar({ round, onOpen }: { round: readonly GearRoundView[]; onOpen: () => void }) {
  const { checked, total, toCheck } = gearRoundCounts(round);
  if (toCheck === 0) return null;
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-info bg-info-soft px-4 py-2" data-gear-round-bar>
      <p className="flex items-center gap-3 text-ring-body font-semibold">
        <Icon name="gear" className="h-6 w-6 shrink-0 text-info" />
        <span className="digits">
        Gear check: {checked} of {total} checked. {toCheck === 1 ? "1 fighter still to check." : `${toCheck} fighters still to check.`}
        </span>
      </p>
      <button type="button" className="btn btn-small text-ring-label" onClick={onOpen}>
        Open the gear check list
      </button>
    </section>
  );
}

export function GearRoundPanel({
  round,
  record,
  onHide,
  capped = false,
}: {
  round: readonly GearRoundView[];
  record: (matchId: string, entry: NewEntry) => boolean;
  onHide: () => void;
  // Under a match: the list scrolls inside a capped height, so the match
  // and anything after it stay on the first screen.
  capped?: boolean;
}) {
  const { checked, total } = gearRoundCounts(round);
  return (
    <section className="rounded-2xl border-2 border-info bg-panel p-4 shadow-card md:p-5" data-gear-round>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-3 text-ring-title font-bold">
            <Icon name="gear" className="h-7 w-7 text-info" />
            Gear check before the first match
          </h2>
          <p className="mt-1 text-ring-label text-soft">
            Check each fighter once, in any order. A match can start as soon as both of its fighters are checked. Anyone not here yet can be
            left for later.
          </p>
        </div>
        <button type="button" className="btn btn-small text-ring-label" onClick={onHide}>
          Hide the list
        </button>
      </div>
      <p className="digits mt-3 text-ring-body font-bold" data-gear-round-progress>
        {checked} of {total} checked
      </p>
      <div className={capped ? "max-h-[40vh] overflow-y-auto overscroll-contain pr-1" : ""} data-gear-round-list>
        {round.map((division) => (
          <Division key={division.divisionId} division={division} record={record} showName={round.length > 1} />
        ))}
      </div>
    </section>
  );
}

function Division({ division, record, showName }: { division: GearRoundView; record: (matchId: string, entry: NewEntry) => boolean; showName: boolean }) {
  const sticker = division.mode === "sticker";
  return (
    <div className="mt-3" data-gear-round-division={division.divisionId}>
      {showName && (
        <h3 className="text-ring-body font-bold">
          {division.division}: {division.checked} of {division.people.length} checked
        </h3>
      )}
      {!sticker && division.checklist.length > 0 && (
        <Disclosure className="mt-2" title="The checklist for each fighter" summaryClassName="min-h-14 text-ring-label text-white" bodyClassName="px-4 pb-3">
          <ul className="list-disc pl-6 text-ring-label">
            {division.checklist.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Disclosure>
      )}
      <ul className="mt-2 grid gap-2 md:grid-cols-2">
        {division.people.map((person) => (
          <PersonRow key={person.personId} person={person} division={division} record={record} />
        ))}
      </ul>
    </div>
  );
}

function PersonRow({ person, division, record }: { person: Person; division: GearRoundView; record: (matchId: string, entry: NewEntry) => boolean }) {
  const [failing, setFailing] = useState(false);
  const [changing, setChanging] = useState(false);
  const [items, setItems] = useState<string[]>([]);
  const sticker = division.mode === "sticker";
  const side: Side = person.side;
  const pass = () => {
    record(person.matchId, { kind: "gear", side, check: division.mode, passed: true });
    setChanging(false);
  };
  const fail = () => {
    record(person.matchId, { kind: "gear", side, check: division.mode, passed: false, ...(items.length > 0 ? { note: items.join("; ").slice(0, 200) } : {}) });
    setFailing(false);
    setChanging(false);
    setItems([]);
  };
  const state = person.state;
  const showButtons = state === "confirm" || (state === "done" && changing);
  return (
    <li className={`rounded-xl border p-3 ${state === "done" ? "border-good" : state === "held" ? "border-warn" : "border-line"}`} data-gear-person={person.personId} data-gear-state={state}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0">
          <span className="block break-words text-ring-body font-bold">{person.name}</span>
          {person.club && <span className="block break-words text-ring-label text-soft">{person.club}</span>}
        </p>
        <p className={`flex items-center gap-1.5 text-ring-label font-semibold ${state === "done" ? "text-good" : state === "held" ? "text-warn" : "text-soft"}`}>
          <Icon name={state === "done" ? "done" : state === "held" ? "alert" : "wait"} className="h-5 w-5" />
          {state === "done" ? (sticker ? "Sticker seen" : "Gear passed") : state === "held" ? "Sent to the gear table" : "Not checked yet"}
        </p>
      </div>
      {failing ? (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-ring-label">Send {person.name} to the gear table? Their matches wait and the desk is told.</p>
          {!sticker && division.checklist.length > 0 && (
            <>
              <p className="text-ring-label text-soft">Tap what failed (optional).</p>
              <div className="flex flex-wrap gap-2">
                {division.checklist.map((line) => {
                  const on = items.includes(line);
                  return (
                    <button
                      key={line}
                      type="button"
                      aria-pressed={on}
                      className={`btn btn-small text-ring-label ${on ? "btn-on" : ""}`}
                      onClick={() => setItems(on ? items.filter((item) => item !== line) : [...items, line])}
                    >
                      {line}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className="btn btn-danger min-h-14 text-ring-body" onClick={fail}>
              {sticker ? "Yes, no sticker" : "Yes, gear failed"}
            </button>
            <button type="button" className="btn min-h-14 text-ring-body" onClick={() => setFailing(false)}>
              Go back
            </button>
          </div>
        </div>
      ) : showButtons ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" className={`btn min-h-14 text-ring-body ${state === "done" ? "border-good" : "btn-primary"}`} onClick={pass}>
            {sticker ? "Sticker seen" : "Gear passed"}
          </button>
          <button
            type="button"
            className="btn btn-danger min-h-14 text-ring-body"
            onClick={() => {
              setItems([]);
              setFailing(true);
            }}
          >
            {sticker ? "No sticker" : "Gear failed"}
          </button>
        </div>
      ) : state === "done" ? (
        <button type="button" className="btn btn-small text-ring-label mt-2" onClick={() => setChanging(true)}>
          Change
        </button>
      ) : (
        <p className="mt-2 text-ring-label text-soft">Their matches wait until the gear table passes their gear. Then check them here again.</p>
      )}
    </li>
  );
}
