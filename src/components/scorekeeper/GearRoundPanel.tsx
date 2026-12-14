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
  mode,
}: {
  round: readonly GearRoundView[];
  record: (matchId: string, entry: NewEntry) => boolean;
  onHide: () => void;
  // "takeover": with a match offered, the list takes over the screen (see
  // Takeover in Scorekeeper.tsx), with a large button back to the match.
  // "page": with no match offered, it is the page. Either way it is never
  // taller than the screen: the list of fighters scrolls inside it.
  mode: "takeover" | "page";
}) {
  const { checked, total } = gearRoundCounts(round);
  const takeover = mode === "takeover";
  // Those still to check come first, so they are on the first screen. The
  // order is set when the list opens and kept while it is open: a fighter
  // just checked stays where they are, so the next tap never lands on a
  // row that moved up under the finger.
  const [firstOrder] = useState(() => {
    const rank = (state: Person["state"]) => (state === "confirm" ? 0 : state === "held" ? 1 : 2);
    const people = round.flatMap((division) => division.people.map((person) => ({ key: `${division.divisionId}:${person.personId}`, rank: rank(person.state) })));
    return new Map(people.sort((a, b) => a.rank - b.rank).map((item, index) => [item.key, index]));
  });
  // The one primary button on the list: on the first fighter still to check.
  const firstToCheck = round
    .flatMap((division) => division.people.filter((person) => person.state === "confirm").map((person) => `${division.divisionId}:${person.personId}`))
    .sort((a, b) => (firstOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (firstOrder.get(b) ?? Number.MAX_SAFE_INTEGER))[0];
  return (
    <section
      className={`flex min-h-0 flex-col rounded-2xl border-2 border-info bg-panel p-4 shadow-card md:p-5 compact:p-3 short:p-3 ${
        takeover
          ? "flex-1 border-4"
          : "max-h-[calc(100dvh-7.5rem)] md:max-h-[calc(100dvh-6.75rem)] compact:max-h-[calc(100dvh-5.75rem)] short:max-h-[calc(100dvh-4.75rem)]"
      }`}
      data-gear-round
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id={takeover ? "step-title" : undefined} className="flex items-center gap-3 text-ring-title font-bold short:text-ring-action">
            <Icon name="gear" className="h-7 w-7 shrink-0 text-info" />
            Gear check before the first match
          </h2>
          <p className="mt-1 text-ring-label text-soft short:line-clamp-2 short:leading-snug">
            Check each fighter once, in any order. A match can start as soon as both of its fighters are checked. Anyone not here yet can be
            left for later.
          </p>
        </div>
        {takeover ? (
          <button type="button" className="btn min-h-16 px-6 text-ring-body max-md:min-h-14 compact:min-h-[84px] short:min-h-[max(3.5rem,11.2vh)]" onClick={onHide} data-step-cancel>
            <Icon name="close" className="h-5 w-5" />
            Back to the match
          </button>
        ) : (
          <button type="button" className="btn btn-small text-ring-label short:min-h-12" onClick={onHide}>
            Hide the list
          </button>
        )}
      </div>
      <p className="digits mt-3 text-ring-body font-bold short:mt-1" data-gear-round-progress>
        {checked} of {total} checked
      </p>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1" data-gear-round-list data-scrolls-inside>
        {round.map((division) => (
          <Division key={division.divisionId} division={division} record={record} showName={round.length > 1} order={firstOrder} primary={firstToCheck} />
        ))}
      </div>
    </section>
  );
}

function Division({
  division,
  record,
  showName,
  order,
  primary,
}: {
  division: GearRoundView;
  record: (matchId: string, entry: NewEntry) => boolean;
  showName: boolean;
  // Where each fighter goes in the list, by division and person (see
  // firstOrder above). Someone added since the list opened goes last.
  order: ReadonlyMap<string, number>;
  // The fighter whose pass button is the primary one, if in this division.
  primary: string | undefined;
}) {
  const sticker = division.mode === "sticker";
  const keyOf = (person: Person) => `${division.divisionId}:${person.personId}`;
  const people = [...division.people].sort((a, b) => (order.get(keyOf(a)) ?? Number.MAX_SAFE_INTEGER) - (order.get(keyOf(b)) ?? Number.MAX_SAFE_INTEGER));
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
        {people.map((person) => (
          <PersonRow key={person.personId} person={person} division={division} record={record} primary={keyOf(person) === primary} />
        ))}
      </ul>
    </div>
  );
}

function PersonRow({
  person,
  division,
  record,
  primary,
}: {
  person: Person;
  division: GearRoundView;
  record: (matchId: string, entry: NewEntry) => boolean;
  // Whether this row's pass button is the list's one primary button.
  primary: boolean;
}) {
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
          <button type="button" className={`btn min-h-14 text-ring-body ${state === "done" ? "border-good" : primary ? "btn-primary" : ""}`} onClick={pass}>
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
