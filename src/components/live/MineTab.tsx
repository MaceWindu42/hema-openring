"use client";

// The "My fighters" tab of the live page: find people by name or club, star
// up to MOST_STARS of them (kept on this phone), and see for each where and
// when they fight next, their pool standing, their path through the
// bracket and their results.
import { useState } from "react";
import { MOST_STARS, aboutOf, overText, searchFighters, starredView, todayWindowText, todayWindows, type FighterDivision, type NextFor, type StarredView } from "@/lib/live-view";
import { PUBLIC_TIMES_NOTE } from "@/lib/schedule";
import type { PublicFighter, PublicState } from "@/lib/public-types";
import { divisionAndStage } from "@/lib/tournament/stage";
import { placeText } from "../division/Placings";
import { PoolTable, poolProgress } from "../division/PoolTable";
import { LiveMatch, Pair, Panel, ResultRow, useLookStyle } from "./parts";

export function MineTab({
  state,
  stars,
  toggle,
  full,
  serverNow,
  lost,
}: {
  state: PublicState;
  stars: PublicFighter[];
  toggle: (fighter: PublicFighter) => void;
  full: boolean;
  serverNow: number;
  lost: boolean;
}) {
  const [query, setQuery] = useState("");
  const found = query.trim() ? searchFighters(state, query) : [];
  const starred = new Set(stars.map((star) => star.id));

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border border-line bg-panel p-3 sm:p-4">
        <label className="label" htmlFor="findFighter">
          Find a fighter
        </label>
        <input
          id="findFighter"
          className="field"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Type a name or a club"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        {stars.length === 0 && query.trim() === "" && (
          <p className="mt-2 text-base text-soft">Star up to {MOST_STARS} people to see where and when they fight next. The stars are kept on this phone.</p>
        )}
        {full && <p className="mt-2 text-base text-warn">You can star up to {MOST_STARS} people. Take a star off someone first.</p>}
        {query.trim() !== "" && (
          <ul className="mt-3 flex flex-col gap-2" aria-label="People found">
            {found.length === 0 && <li className="text-base text-soft">Nobody matches that. Check the spelling, or try the club.</li>}
            {found.map((fighter) => (
              <li key={fighter.id} className="flex items-center gap-2 rounded-xl border border-line bg-raised py-1 pl-3 pr-1">
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">{fighter.name}</span>
                  {fighter.club && <span className="block break-words text-sm text-soft">{fighter.club}</span>}
                </span>
                <StarButton on={starred.has(fighter.id)} name={fighter.name} onClick={() => toggle(fighter)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {stars.map((star) => (
        <StarredCard key={star.id} view={starredView(state, star)} unstar={() => toggle(star)} serverNow={serverNow} lost={lost} open={stars.length === 1} />
      ))}
    </div>
  );
}

function StarIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
      <path
        d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"
        fill={on ? "var(--color-accent)" : "none"}
        stroke={on ? "var(--color-accent)" : "currentColor"}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StarButton({ on, name, onClick }: { on: boolean; name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-1.5 rounded-xl px-3 text-base font-semibold hover:bg-line/40"
      aria-pressed={on}
      aria-label={on ? `Take the star off ${name}` : `Star ${name}`}
      onClick={onClick}
    >
      <StarIcon on={on} />
      <span className={on ? "text-accent" : ""}>{on ? "Starred" : "Star"}</span>
    </button>
  );
}

const NEXT_TONE: Record<NextFor["tone"], string> = {
  on: "bg-good text-black",
  call: "bg-accent text-black",
  soon: "bg-accent-soft text-accent",
  later: "bg-raised text-white",
  none: "bg-raised text-soft",
  withdrawn: "bg-raised text-warn",
};

function StarredCard({ view, unstar, serverNow, lost, open: openAtFirst }: { view: StarredView; unstar: () => void; serverNow: number; lost: boolean; open: boolean }) {
  const [open, setOpen] = useState(openAtFirst);
  const { fighter, next, matches, divisions } = view;
  const name = fighter.name || "Someone no longer listed";
  const hasMore = !view.withdrawn && (matches.onNow.length + matches.waiting.length + matches.finished.length > 0 || divisions.length > 0);
  return (
    <section className="rounded-xl border border-line bg-panel p-3 sm:p-4" data-starred={fighter.id} aria-label={name}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-2xl font-bold leading-tight">{name}</h2>
          {fighter.club && <p className="break-words text-sm text-soft">{fighter.club}</p>}
        </div>
        <StarButton on name={name} onClick={unstar} />
      </div>
      <p className={`mt-2 rounded-lg px-3 py-2 text-lg font-bold ${NEXT_TONE[next.tone]}`} data-next-for={fighter.id}>
        {next.text}
      </p>

      {!view.withdrawn && <NextDetail view={view} serverNow={serverNow} lost={lost} />}
      {!view.withdrawn && view.withdrawnFrom.length > 0 && <p className="mt-2 text-base text-warn">Withdrawn from {view.withdrawnFrom.join(", ")}</p>}

      {hasMore && (
        <button type="button" className="btn mt-3 w-full" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : "Pool, bracket and results"}
        </button>
      )}
      {open && hasMore && (
        <div className="mt-3 flex flex-col gap-4">
          {divisions.map((item) => (
            <InDivision key={item.id} item={item} fighterId={fighter.id} />
          ))}
          {matches.finished.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-lg font-bold">Results</h3>
              {matches.finished.map((item) => (
                <ResultRow key={item.match.id} result={item.match} lead={item.outcome === "won" ? "Won" : item.outcome === "lost" ? "Lost" : item.outcome === "draw" ? "Draw" : "Both lost"} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// The match on now, then the matches still to come, in the order they are
// likely to come up. The first one's place is already in the line above.
function NextDetail({ view, serverNow, lost }: { view: StarredView; serverNow: number; lost: boolean }) {
  const on = view.matches.onNow[0];
  const waiting = view.matches.waiting;
  const windows = todayWindows(view.matches);
  const timed = waiting.some((item) => aboutOf(item.match));
  return (
    <>
      {timed && (
        <div className="mt-2 rounded-lg border border-line px-3 py-2" data-today-windows={view.fighter.id}>
          <p className="text-sm font-bold text-soft">Still to fight today</p>
          <ul className="flex flex-col gap-0.5 text-base">
            {windows.map((window) => (
              <li key={`${window.division}-${window.label}`} className="break-words">
                {todayWindowText(window)}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm font-semibold text-accent">{PUBLIC_TIMES_NOTE}</p>
        </div>
      )}
      {on && (
        <div className="mt-2">
          <p className="text-sm text-soft">{divisionAndStage(on.match.division, on.match.stage)}</p>
          <LiveMatch match={on.match} serverNow={serverNow} connected={!lost} over={on.match.finishText || on.match.finish ? overText(on.match) : null} />
        </div>
      )}
      {waiting.length > 0 && (
        <ol className="mt-2 flex flex-col gap-2">
          {on && <li className="text-sm font-bold text-soft">Still to fight</li>}
          {waiting.map((item, index) => (
            <li key={item.match.id} className={index === 0 && !on ? "" : "border-t border-line pt-2"}>
              {(index > 0 || on) && (
                <p className="text-sm font-semibold text-soft">
                  {item.place}
                  {aboutOf(item.match) ? <span className="digits text-accent">, about {aboutOf(item.match)}</span> : null}
                </p>
              )}
              <Pair match={item.match} />
              <p className="text-sm text-soft">{divisionAndStage(item.match.division, item.match.stage)}</p>
              {item.waitingFor && <p className="text-sm text-warn">{item.waitingFor}. This match keeps its place.</p>}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

// The person in one division: their placing, pool standing and bracket path.
function InDivision({ item, fighterId }: { item: FighterDivision; fighterId: string }) {
  const style = useLookStyle(item.id);
  return (
    <Panel className="flex flex-col gap-3 bg-ink" style={style} data-fighter-division={item.id}>
      <h3 className="text-xl font-bold">{item.name}</h3>
      {item.placing && (
        <p className="text-lg">
          <span className={`font-black ${item.placing.place <= 3 ? "text-accent" : ""}`}>{placeText(item.placing)}</span>
          <span className="text-soft">{item.final ? ". Final placing." : ". Provisional until the organiser marks the division final."}</span>
        </p>
      )}
      {item.path.length > 0 && (
        <div>
          <h4 className="text-base font-bold">
            Bracket path{item.seed !== null && <span className="font-normal text-soft"> (seed {item.seed})</span>}
          </h4>
          <ol className="mt-1 flex flex-col gap-1">
            {item.path.map((step) => (
              <li key={`${step.part}-${step.name}`} className={`rounded-lg border px-3 py-2 ${step.status === "on" ? "border-accent" : "border-line"}`}>
                <span className={step.outcome === "won" ? "font-bold" : step.outcome === "lost" ? "text-soft" : ""}>{step.line}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {item.pool && (
        <div>
          <h4 className="text-base font-bold">
            {item.pool.standing}
            <span className="font-normal text-soft"> {poolProgress(item.pool.pool)}.</span>
          </h4>
          <div className="mt-1 text-[15px]">
            <PoolTable rows={item.pool.pool.rows} columns={item.columns} highlight={new Set([fighterId])} showClub={false} caption={item.pool.pool.name} />
          </div>
        </div>
      )}
    </Panel>
  );
}
