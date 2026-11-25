"use client";

// The "Results" and "Brackets" tabs of the live page. Results: final
// placings for divisions marked final, then every finished match, newest
// first, with a division filter. Brackets: every division, those not
// started included, with its pool tables and its bracket tree.
import { useState } from "react";
import { divisionEntries, finalPlacings, fightingNow, resultsFor, type DivisionEntry } from "@/lib/live-view";
import type { PublicState } from "@/lib/public-types";
import { BracketParts } from "../division/Bracket";
import { Placings } from "../division/Placings";
import { PoolTable, poolProgress } from "../division/PoolTable";
import { Panel, Quiet, ResultRow, useLookStyle } from "./parts";

// How many results show before "Show more".
const FIRST_ROWS = 20;

export function ResultsTab({ state }: { state: PublicState }) {
  const [divisionId, setDivisionId] = useState<string>("");
  const [shown, setShown] = useState(FIRST_ROWS);
  const finals = finalPlacings(state).filter((division) => !divisionId || division.id === divisionId);
  const results = resultsFor(state, divisionId || null);
  // Only divisions that have a result or placings are worth filtering by.
  const withResults = new Set(state.finished.map((item) => item.divisionId));
  const choices = divisionEntries(state).filter((entry) => withResults.has(entry.id) || entry.division?.placings);

  return (
    <div className="flex flex-col gap-4">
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
        {results.length === 0 && <Quiet>No matches have finished yet.</Quiet>}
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
  const entries = divisionEntries(state);
  if (entries.length === 0) return <Quiet>No divisions have been set up yet.</Quiet>;
  // The one picked, else the first that has something to show.
  const chosen = entries.find((entry) => entry.id === picked) ?? entries.find((entry) => entry.division) ?? entries[0];
  return (
    <div className="flex flex-col gap-4">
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
      {division && !division.bracket && division.pools.length > 0 && !/^pools only/i.test(entry.format) && (
        <Quiet>The bracket is drawn once the pools are finished.</Quiet>
      )}
    </section>
  );
}
