"use client";

// The "Results" and "Brackets" tabs of the live page. Results: final
// placings for divisions marked final, then every finished match, newest
// first, with a division filter. Brackets: every division, those not
// started included, with its pool tables and its bracket tree.
//
// On an event of several days both tabs have a day picker, "Today" first,
// and a match on now is listed above whatever day is picked.
import { useState } from "react";
import { divisionEntries, finalPlacings, fightingNow, formatHasBracket, formatHasFinalPool, liveDayItems, resultsFor, type DivisionEntry } from "@/lib/live-view";
import { divisionOnDay, publicDays, resultOnDay, runningDayId } from "@/lib/public-days";
import type { PublicState } from "@/lib/public-types";
import { BracketParts } from "../division/Bracket";
import { Placings } from "../division/Placings";
import { PoolTable, poolProgress } from "../division/PoolTable";
import { Panel, Quiet, ResultRow, useLookStyle } from "./parts";

// How many results show before "Show more".
const FIRST_ROWS = 20;

// Each day of an event of several days, the running one marked "(today)"
// and picked at first. Nothing on a one-day event.
function LiveDayPicker({ state, value, onChange }: { state: PublicState; value: string; onChange: (value: string) => void }) {
  const items = liveDayItems(state);
  if (items.length === 0) return null;
  return (
    <div role="group" aria-label="Which day" className="flex flex-wrap gap-2" data-live-days>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === value}
          className={`min-h-12 rounded-xl border-2 px-3 text-base font-semibold ${item.id === value ? "border-accent bg-raised" : "border-line bg-panel text-soft"}`}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

// The matches on now, whatever day is picked, on an event of several days.
function OnNowLine({ state }: { state: PublicState }) {
  if (publicDays(state).length === 0) return null;
  const on = state.rings.filter((ring) => ring.current?.started);
  if (on.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 rounded-xl border border-accent bg-panel px-3 py-2 text-base" aria-label="On now" data-live-on-now>
      {on.map((ring) => (
        <li key={ring.number}>
          <span className="font-semibold text-accent">On now, ring {ring.number}: </span>
          {ring.current?.red.name} against {ring.current?.blue.name}
        </li>
      ))}
    </ul>
  );
}

// The day picked: the running day for "today", none on a one-day event.
const pickedDay = (state: PublicState, value: string): string | null => (publicDays(state).length === 0 ? null : value === "today" ? runningDayId(state) : value);

export function ResultsTab({ state }: { state: PublicState }) {
  const [divisionId, setDivisionId] = useState<string>("");
  const [shown, setShown] = useState(FIRST_ROWS);
  const [day, setDay] = useState("today");
  const dayId = pickedDay(state, day);
  const finals = finalPlacings(state).filter((division) => (!divisionId || division.id === divisionId) && divisionOnDay(state, division.id, dayId));
  const results = resultsFor(state, divisionId || null).filter((result) => resultOnDay(result, dayId));
  // Only divisions that have a result or placings are worth filtering by.
  const withResults = new Set(state.finished.filter((result) => resultOnDay(result, dayId)).map((item) => item.divisionId));
  const choices = divisionEntries(state).filter((entry) => (withResults.has(entry.id) || entry.division?.placings) && divisionOnDay(state, entry.id, dayId));

  return (
    <div className="flex flex-col gap-4">
      <LiveDayPicker
        state={state}
        value={day}
        onChange={(value) => {
          setDay(value);
          setDivisionId("");
          setShown(FIRST_ROWS);
        }}
      />
      <OnNowLine state={state} />
      {choices.length > 1 && (
        <div>
          <label className="label" htmlFor="resultsDivision">
            Division
          </label>
          <select
            id="resultsDivision"
            className="field"
            value={divisionId}
            onChange={(event) => {
              setDivisionId(event.target.value);
              setShown(FIRST_ROWS);
            }}
          >
            <option value="">All divisions</option>
            {choices.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {finals.map((division) => (
        <FinalPlacings key={division.id} division={division} />
      ))}

      <section className="flex flex-col gap-2" aria-label="Finished matches">
        <h2 className="text-xl font-bold">Finished matches</h2>
        {results.length === 0 && <Quiet>{dayId ? "No matches have finished on this day yet." : "No matches have finished yet."}</Quiet>}
        {results.slice(0, shown).map((result) => (
          <ResultRow key={result.id} result={result} />
        ))}
        {results.length > shown && (
          <button type="button" className="btn w-full" onClick={() => setShown(shown + FIRST_ROWS * 2)}>
            Show more ({results.length - shown} older)
          </button>
        )}
      </section>
    </div>
  );
}

function FinalPlacings({ division }: { division: ReturnType<typeof finalPlacings>[number] }) {
  const [all, setAll] = useState(false);
  const style = useLookStyle(division.id);
  const placings = division.placings ?? [];
  return (
    <Panel style={style} data-final-placings={division.id}>
      <h2 className="text-xl font-bold">{division.name}</h2>
      <div className="mt-1 text-lg">
        <Placings placings={placings} final={division.final} limit={all ? undefined : 4} />
      </div>
      {placings.length > 4 && (
        <button type="button" className="btn mt-2 w-full" onClick={() => setAll(!all)}>
          {all ? "Show the top four" : `Show all ${placings.length} placings`}
        </button>
      )}
    </Panel>
  );
}

export function BracketsTab({ state, picked, pick }: { state: PublicState; picked: string | null; pick: (id: string) => void }) {
  const [day, setDay] = useState("today");
  const dayId = pickedDay(state, day);
  const all = divisionEntries(state);
  if (all.length === 0) return <Quiet>No divisions have been set up yet.</Quiet>;
  const entries = all.filter((entry) => divisionOnDay(state, entry.id, dayId));
  const picker = (
    <>
      <LiveDayPicker state={state} value={day} onChange={setDay} />
      <OnNowLine state={state} />
    </>
  );
  if (entries.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        {picker}
        <Quiet>No divisions are fought on this day.</Quiet>
      </div>
    );
  }
  // The one picked, else the first that has something to show.
  const chosen = entries.find((entry) => entry.id === picked) ?? entries.find((entry) => entry.division) ?? entries[0];
  return (
    <div className="flex flex-col gap-4">
      {picker}
      <div role="group" aria-label="Division" className="flex flex-wrap gap-2">
        {entries.map((entry) => {
          const on = entry.id === chosen.id;
          return (
            <button
              key={entry.id}
              type="button"
              aria-pressed={on}
              className={`flex min-h-12 min-w-0 max-w-full flex-col items-start justify-center rounded-xl border-2 px-3 py-1 text-left ${
                on ? "border-accent bg-raised" : "border-line bg-panel"
              }`}
              onClick={() => pick(entry.id)}
            >
              <span className="break-words text-base font-semibold">{entry.name}</span>
              <span className="text-sm text-soft">{entry.status}</span>
            </button>
          );
        })}
      </div>
      <DivisionView entry={chosen} busy={fightingNow(state)} />
    </div>
  );
}

function DivisionView({ entry, busy }: { entry: DivisionEntry; busy: ReadonlySet<string> }) {
  const style = useLookStyle(entry.id);
  const division = entry.division;
  const withdrawn = new Set((division?.withdrawn ?? []).map((fighter) => fighter.id));
  return (
    <section className="flex flex-col gap-3" style={style} data-live-division={entry.id} aria-label={entry.name}>
      <div>
        <h2 className="break-words text-2xl font-bold">{entry.name}</h2>
        <p className="text-base text-soft">
          {entry.format}. {entry.status}.
        </p>
      </div>
      {!division && <Quiet>{entry.status}. It shows here as soon as the organiser draws it.</Quiet>}
      {division?.placings && (
        <Panel className="text-lg">
          <Placings placings={division.placings} final={division.final} />
        </Panel>
      )}
      {division?.bracket && (
        <Panel>
          <h3 className="text-lg font-bold">Bracket</h3>
          <div className="mt-2" data-bracket-box>
            <BracketParts bracket={division.bracket} />
          </div>
        </Panel>
      )}
      {division?.finalPool && (
        <Panel data-live-final-pool>
          <h3 className="text-lg font-bold">{division.finalPool.name}</h3>
          <p className="text-sm text-soft">
            Ring {division.finalPool.ringNumber}. {poolProgress(division.finalPool)}. Its table decides 1st, 2nd and 3rd.
            {division.finalPool.rows.some((row) => busy.has(row.fighter.id)) ? " Highlighted: fighting now." : ""}
          </p>
          <div className="mt-1 text-[15px]">
            <PoolTable rows={division.finalPool.rows} columns={division.columns} highlight={busy} withdrawn={withdrawn} showClub={false} caption={`${division.name}, ${division.finalPool.name}`} />
          </div>
        </Panel>
      )}
      {division && (division.withdrawn ?? []).length > 0 && (
        <p className="text-base text-soft" data-withdrawn>
          Withdrawn: {(division.withdrawn ?? []).map((fighter) => fighter.name).join(", ")}
        </p>
      )}
      {division && division.pools.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2">
          {division.pools.map((pool) => (
            <Panel key={pool.number} data-live-pool={pool.number}>
              <h3 className="text-lg font-bold">{pool.name}</h3>
              <p className="text-sm text-soft">
                Ring {pool.ringNumber}. {poolProgress(pool)}.
                {pool.rows.some((row) => busy.has(row.fighter.id)) ? " Highlighted: fighting now." : ""}
              </p>
              <div className="mt-1 text-[15px]">
                <PoolTable rows={pool.rows} columns={division.columns} highlight={busy} withdrawn={withdrawn} showClub={false} caption={`${division.name}, ${pool.name}`} />
              </div>
            </Panel>
          ))}
        </div>
      )}
      {division && !division.bracket && !division.finalPool && division.pools.length > 0 && formatHasBracket(entry.format) && (
        <Quiet>The bracket is drawn once the pools are finished.</Quiet>
      )}
      {division && !division.finalPool && division.pools.length > 0 && formatHasFinalPool(entry.format) && <Quiet>The final pool is drawn once the pools are finished.</Quiet>}
    </section>
  );
}
