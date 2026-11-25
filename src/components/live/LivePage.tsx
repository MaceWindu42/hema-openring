"use client";

// The public live page, for spectators' and fighters' phones: every ring's
// current match and score, what is up next, and what has finished. "Find a
// fighter" narrows it to one person's matches across every ring.
//
// It only reads. There is nothing on it that changes anything, and it needs
// no sign-in. It asks the server for news every few seconds, and stops
// asking while the phone's screen is off or the page is in the background.
//
// No start times are shown anywhere: a waiting match says how many matches
// are ahead of it, because fights overrun.
import { createContext, useContext, useEffect, useState } from "react";
import { fighterDivisions, fighterMatches, searchFighters, type FighterDivision, type FighterMatches } from "@/lib/live-view";
import { announcementsAt, clockLabel, clockShown, finalCallText, resultLine } from "@/lib/overview";
import { DEFAULT_LOOK, lookStyle } from "@/lib/look";
import {
  lookForDivision,
  type PublicCurrent,
  type PublicDivision,
  type PublicFighter,
  type PublicResult,
  type PublicRing,
  type PublicScorecard,
  type PublicState,
  type PublicWaiting,
} from "@/lib/public-types";
import { divisionAndStage } from "@/lib/tournament/stage";
import { BracketParts } from "../division/Bracket";
import { Placings, placeText } from "../division/Placings";
import { PoolTable, poolProgress } from "../division/PoolTable";
import { formatClock } from "@/lib/scoring/describe";
import { Logo } from "../Logo";
import { linkStatusOf, useNow, usePublicState } from "../use-public-state";

const STORAGE_KEY = "openring.live.fighter";
// How many rows a long list shows before "Show more".
const FIRST_ROWS = 20;
const NEXT_PER_RING = 3;

// The event's look and each division's, so that every match on the page is
// drawn in its own division's corner colours.
const LooksContext = createContext<Pick<PublicState, "look" | "divisionLooks">>({ look: DEFAULT_LOOK, divisionLooks: [] });

function useLookStyle(divisionId: string | null | undefined): React.CSSProperties {
  return lookStyle(lookForDivision(useContext(LooksContext), divisionId));
}

export function LivePage() {
  const live = usePublicState("live", { pauseWhenHidden: true });
  const now = useNow(1000);
  const [fighterId, setFighterId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  // Remember who was being followed, so a refresh comes back to them.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      // This reads the phone's own storage, which only exists in a browser.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setFighterId(saved);
    } catch {
      // Private browsing: nothing is remembered, and nothing breaks.
    }
  }, []);

  const follow = (id: string | null) => {
    setFighterId(id);
    setQuery("");
    try {
      if (id) window.localStorage.setItem(STORAGE_KEY, id);
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // See above.
    }
  };

  const { state } = live;
  if (!state) {
    return (
      <Page title="Live scores">
        <p className="card text-lg">
          {live.notSetUp ? "This event has not been set up yet. Check back soon." : "Connecting. This page keeps trying by itself."}
        </p>
      </Page>
    );
  }

  const serverNow = now + live.offsetMs;
  // Several answers missing in a row (see link-health.ts), not just one.
  const link = linkStatusOf(live, now);
  const stale = link === "offline";
  const calls = announcementsAt(state, serverNow).filter((item) => item.kind === "finalCall");
  const followed = fighterId ? fighterMatches(state, fighterId) : null;
  const followedDivisions = fighterId ? fighterDivisions(state, fighterId) : [];
  // Someone drawn into a pool or a bracket may have no match listed yet.
  const followedPerson = followed?.fighter ?? followedDivisions.find((item) => item.pool)?.pool?.row.fighter ?? followedDivisions[0]?.placing?.fighter ?? null;

  return (
    <LooksContext.Provider value={state}>
    <Page title={state.tournamentName} logo={state.look?.logo ?? null}>
      {stale && (
        <p className="notice notice-warn" role="status">
          No news from the server for a moment. This page keeps trying by itself. Check you are still on the hall&apos;s Wi-Fi.
        </p>
      )}
      {link === "slow" && (
        <p className="notice" role="status">
          The server is slow to answer at the moment, so scores may be a few seconds behind.
        </p>
      )}

      {calls.map((call) => (
        <p key={call.key} className="rounded-xl bg-accent px-4 py-3 text-lg font-black text-black" role="status">
          {finalCallText(call.name, call.ringNumber)}
        </p>
      ))}

      <FindFighter state={state} query={query} setQuery={setQuery} followed={followed ? { ...followed, fighter: followedPerson } : null} follow={follow} />

      {followed && followedPerson ? (
        <>
          {followedDivisions.map((item) => (
            <FighterInDivision key={item.id} item={item} fighterId={followedPerson.id} />
          ))}
          <OneFighter matches={followed} serverNow={serverNow} lost={stale} hasDivisions={followedDivisions.length > 0} />
        </>
      ) : (
        <Everything state={state} serverNow={serverNow} lost={stale} />
      )}

      <p className="text-sm text-soft">Scores update by themselves every few seconds. Matches start when the one before ends, so no start times are shown.</p>
    </Page>
    </LooksContext.Provider>
  );
}

function Page({ title, logo = null, children }: { title: string; logo?: string | null; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4 pb-16">
      <header className="flex items-center gap-3">
        {logo && <Logo src={logo} className="h-16 max-w-24" />}
        <div className="min-w-0">
          <p className="text-base font-semibold text-soft">Live scores</p>
          <h1 className="break-words text-3xl font-bold">{title}</h1>
        </div>
      </header>
      {children}
    </main>
  );
}

// ---------------------------------------------------------------------------
// Find a fighter
// ---------------------------------------------------------------------------

function FindFighter({
  state,
  query,
  setQuery,
  followed,
  follow,
}: {
  state: PublicState;
  query: string;
  setQuery: (value: string) => void;
  followed: FighterMatches | null;
  follow: (id: string | null) => void;
}) {
  const found = query.trim() ? searchFighters(state, query) : [];
  return (
    <section className="card">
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
      {query.trim() !== "" && (
        <ul className="mt-3 flex flex-col gap-2" aria-label="People found">
          {found.length === 0 && <li className="text-base text-soft">Nobody with a match matches that. Check the spelling, or try the club.</li>}
          {found.map((fighter) => (
            <li key={fighter.id}>
              <button type="button" className="btn w-full flex-col items-start gap-0 text-left" onClick={() => follow(fighter.id)}>
                <span className="break-words">{fighter.name}</span>
                {fighter.club && <span className="break-words text-sm font-normal text-soft">{fighter.club}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {followed && query.trim() === "" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          {followed.fighter ? (
            <p className="min-w-0 break-words text-base">
              Showing only <span className="font-bold">{followed.fighter.name}</span>
              {followed.fighter.club ? `, ${followed.fighter.club}` : ""}
            </p>
          ) : (
            <p className="min-w-0 text-base text-soft">The person you were following has no matches listed now.</p>
          )}
          <button type="button" className="btn" onClick={() => follow(null)}>
            Show everyone
          </button>
        </div>
      )}
    </section>
  );
}

function OneFighter({ matches, serverNow, lost, hasDivisions }: { matches: FighterMatches; serverNow: number; lost: boolean; hasDivisions: boolean }) {
  const nothing = matches.onNow.length === 0 && matches.waiting.length === 0 && matches.finished.length === 0;
  return (
    <>
      {nothing && <p className="card text-base text-soft">{hasDivisions ? "No matches listed on the rings for this person just now." : "No matches listed for this person."}</p>}
      {matches.onNow.length > 0 && (
        <Section title="On now">
          {matches.onNow.map((item) => (
            <ScoreCard key={item.match.id} ringNumber={item.ringNumber} match={item.match} serverNow={serverNow} connected={!lost} />
          ))}
        </Section>
      )}
      {matches.waiting.length > 0 && (
        <Section title="Still to fight">
          {matches.waiting.map((item) => (
            <div key={item.match.id} className="rounded-xl border border-line bg-panel p-3">
              <p className="text-lg font-bold text-accent">{item.place}</p>
              <Pair match={item.match} />
              <p className="text-sm text-soft">{divisionAndStage(item.match.division, item.match.stage)}</p>
              {item.finalCall && <p className="mt-2 rounded-lg bg-accent px-3 py-1 font-bold text-black">Final call: go to ring {item.ringNumber} now</p>}
              {item.waitingFor && <p className="mt-1 text-sm text-soft">{item.waitingFor}. This match keeps its place.</p>}
            </div>
          ))}
        </Section>
      )}
      {matches.finished.length > 0 && (
        <Section title="Finished">
          {matches.finished.map((item) => (
            <ResultRow key={item.match.id} result={item.match} lead={outcomeWord(item.outcome)} />
          ))}
        </Section>
      )}
    </>
  );
}

const outcomeWord = (outcome: "won" | "lost" | "draw" | "both lost") =>
  outcome === "won" ? "Won" : outcome === "lost" ? "Lost" : outcome === "draw" ? "Draw" : "Both lost";

// ---------------------------------------------------------------------------
// Everyone
// ---------------------------------------------------------------------------

function Everything({ state, serverNow, lost }: { state: PublicState; serverNow: number; lost: boolean }) {
  const [allFinished, setAllFinished] = useState(false);
  const [openRing, setOpenRing] = useState<number | null>(null);
  const active = state.rings.filter((ring) => ring.current !== null || ring.waiting.length > 0);
  const finished = allFinished ? state.finished : state.finished.slice(0, FIRST_ROWS);

  return (
    <>
      <Section title="On now">
        {active.length === 0 && <p className="text-base text-soft">No matches are on or waiting.</p>}
        {active.map((ring) => (
          <RingNow key={ring.number} ring={ring} serverNow={serverNow} lost={lost} />
        ))}
      </Section>

      {active.some((ring) => upNext(ring).length > 0) && (
        <Section title="Up next">
          {active.map((ring) => {
            const list = upNext(ring);
            if (list.length === 0) return null;
            const open = openRing === ring.number;
            const shown = open ? list : list.slice(0, NEXT_PER_RING);
            return (
              <div key={ring.number} className="rounded-xl border border-line bg-panel p-3">
                <h3 className="text-lg font-bold">Ring {ring.number}</h3>
                <ol className="mt-1 flex flex-col gap-2">
                  {shown.map((match, index) => (
                    <li key={match.id} className="flex gap-3">
                      <span className="digits w-6 shrink-0 text-soft">{index + 1}.</span>
                      <span className="min-w-0 flex-1">
                        <Pair match={match} />
                        <span className="block text-sm text-soft">
                          {divisionAndStage(match.division, match.stage)}
                          {"waitingFor" in match && match.waitingFor ? `. ${match.waitingFor}` : ""}
                        </span>
                      </span>
                    </li>
                  ))}
                </ol>
                {list.length > NEXT_PER_RING && (
                  <button type="button" className="btn mt-3 w-full" onClick={() => setOpenRing(open ? null : ring.number)}>
                    {open ? "Show fewer" : `Show all ${list.length} waiting on ring ${ring.number}`}
                  </button>
                )}
              </div>
            );
          })}
        </Section>
      )}

      {(state.divisions ?? []).length > 0 && (
        <Section title="Pools and brackets">
          {state.divisions.map((division) => (
            <DivisionCard key={division.id} division={division} />
          ))}
        </Section>
      )}

      <Section title="Finished">
        {state.finished.length === 0 && <p className="text-base text-soft">No matches have finished yet.</p>}
        {finished.map((result) => (
          <ResultRow key={result.id} result={result} />
        ))}
        {state.finished.length > FIRST_ROWS && (
          <button type="button" className="btn w-full" onClick={() => setAllFinished(!allFinished)}>
            {allFinished ? "Show only the latest" : `Show all ${state.finished.length} finished matches`}
          </button>
        )}
      </Section>
    </>
  );
}

// The matches still to start on a ring, in order.
function upNext(ring: PublicRing): (PublicCurrent | PublicWaiting)[] {
  const list: (PublicCurrent | PublicWaiting)[] = [];
  if (ring.current && !ring.current.started) list.push(ring.current);
  list.push(...ring.waiting);
  return list;
}

function RingNow({ ring, serverNow, lost }: { ring: PublicRing; serverNow: number; lost: boolean }) {
  const current = ring.current;
  if (current && current.started) {
    return <ScoreCard ringNumber={ring.number} match={current} serverNow={serverNow} connected={!lost && ring.connected === true} />;
  }
  const blocked = ring.waiting.find((match) => match.waitingFor) ?? null;
  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <h3 className="text-lg font-bold">Ring {ring.number}</h3>
      {ring.lastResult && (
        <p className="mt-1 text-base">
          <span className="text-soft">Just finished: </span>
          {resultLine(ring.lastResult)}
        </p>
      )}
      {current ? (
        <div className="mt-1">
          <p className="text-sm font-bold uppercase tracking-wide text-accent">Next</p>
          <Pair match={current} />
          <p className="text-sm text-soft">{divisionAndStage(current.division, current.stage)}</p>
        </div>
      ) : (
        <p className="mt-1 text-base text-soft">{blocked?.waitingFor ?? "Between matches."}</p>
      )}
    </div>
  );
}

function ScoreCard({ ringNumber, match, serverNow, connected }: { ringNumber: number; match: PublicCurrent; serverNow: number; connected: boolean }) {
  const shown = clockShown(match, serverNow);
  const style = useLookStyle(match.divisionId);
  return (
    <div className="rounded-xl border border-line bg-panel p-3" style={style}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-lg font-bold">Ring {ringNumber}</h3>
        <p className="min-w-0 truncate text-sm text-soft">{divisionAndStage(match.division, match.stage)}</p>
      </div>
      {connected ? (
        <>
          <ScoreLine side="red" fighter={match.red} score={match.score.red} />
          <ScoreLine side="blue" fighter={match.blue} score={match.score.blue} />
          <p className="mt-2 text-base">
            <span className="digits font-bold">{formatClock(shown.ms)}</span>
            <span className="text-soft">
              {" "}
              {match.timeLimitMs === null ? "gone" : "left"}. {clockLabel(match, shown.timeUp)}.
            </span>
          </p>
        </>
      ) : (
        <>
          <div className="mt-2">
            <Pair match={match} />
          </div>
          <p className="mt-2 rounded-lg bg-warn px-3 py-1 font-bold text-black">Not connected: the score will show again shortly</p>
        </>
      )}
    </div>
  );
}

function ScoreLine({ side, fighter, score }: { side: "red" | "blue"; fighter: PublicFighter; score: number }) {
  return (
    <div className={`mt-2 flex items-center gap-3 rounded-lg px-3 py-2 ${side === "red" ? "corner-red" : "corner-blue"}`}>
      <p className="min-w-0 flex-1">
        <span className="block break-words text-lg font-bold leading-tight">{fighter.name}</span>
        {fighter.club && <span className="block break-words text-sm">{fighter.club}</span>}
      </p>
      <p className="digits text-4xl font-black leading-none">{score}</p>
    </div>
  );
}

// "Red name against Blue name", each with a dot in their corner's colour.
function Pair({ match }: { match: { red: PublicFighter; blue: PublicFighter; divisionId?: string } }) {
  const style = useLookStyle(match.divisionId);
  return (
    <span className="block break-words text-base font-semibold leading-snug" style={style}>
      <span className="ov-dot dot-red" />
      {match.red.name} <span className="font-normal text-soft">against</span> <span className="ov-dot dot-blue" />
      {match.blue.name}
    </span>
  );
}

// A finished match. Tapping it opens its scorecard: how it ended and every
// exchange in order, asked for from the server only when wanted.
function ResultRow({ result, lead }: { result: PublicResult; lead?: string }) {
  const forfeit = result.reason === "forfeit";
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<PublicScorecard | null>(null);
  const [failed, setFailed] = useState(false);
  const style = useLookStyle(result.divisionId);
  const look = lookForDivision(useContext(LooksContext), result.divisionId);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !card) {
      setFailed(false);
      fetch(`/api/live/match/${encodeURIComponent(result.id)}`, { cache: "no-store" })
        .then((response) => (response.ok ? (response.json() as Promise<PublicScorecard>) : Promise.reject(new Error("not found"))))
        .then(setCard)
        .catch(() => setFailed(true));
    }
  };

  return (
    <div className="rounded-xl border border-line bg-panel" style={style} data-result={result.id}>
      <button type="button" className="flex min-h-12 w-full items-start gap-3 p-3 text-left" aria-expanded={open} onClick={toggle}>
        <span className="block min-w-0 flex-1">
          {lead && <span className="block text-lg font-bold text-accent">{lead}</span>}
          <Pair match={result} />
          <span className="block text-sm text-soft">
            Ring {result.ringNumber}. {divisionAndStage(result.division, result.stage)}. {result.text}.
          </span>
          <span className="mt-1 block text-sm font-semibold text-accent">{open ? "Hide the scorecard" : "Tap for the scorecard"}</span>
        </span>
        {!forfeit && (
          <span className="digits shrink-0 text-2xl font-black">
            {result.score.red} to {result.score.blue}
          </span>
        )}
      </button>
      {open && (
        <div className="border-t border-line p-3" data-scorecard>
          {failed && <p className="text-base text-warn">The scorecard could not be loaded. Tap again to try once more.</p>}
          {!failed && !card && <p className="text-base text-soft">Loading the scorecard.</p>}
          {card && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {(["red", "blue"] as const).map((corner) => (
                  <div key={corner} className={`min-w-0 rounded-lg p-2 ${corner === "red" ? "corner-red" : "corner-blue"}`}>
                    <p className="text-xs font-bold uppercase tracking-wide">
                      {look[corner].name}
                      {card.result.winner === corner ? ": winner" : ""}
                    </p>
                    <p className="truncate font-bold">{card.result[corner].name}</p>
                    <p className="digits text-3xl font-black">{card.result.score[corner]}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-base">
                <span className="font-semibold">{card.ending}.</span> {card.result.text}.
              </p>
              {card.exchanges.length === 0 ? (
                <p className="mt-2 text-base text-soft">No exchanges were recorded.</p>
              ) : (
                <ol className="mt-2 flex flex-col gap-1 text-base">
                  {card.exchanges.map((exchange, index) => (
                    <li key={index} className="flex gap-3">
                      <span className="digits w-12 shrink-0 text-soft">{exchange.clock}</span>
                      <span className="min-w-0 flex-1">{exchange.text}</span>
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-2xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Pools and brackets
// ---------------------------------------------------------------------------

// One division: its placings once known, then its bracket, then its pool
// tables. Folded away until tapped, so the page stays short.
function DivisionCard({ division }: { division: PublicDivision }) {
  const style = useLookStyle(division.id);
  const stage = division.placings
    ? division.final
      ? "Final placings"
      : "Placings, provisional"
    : division.bracket
      ? "Bracket under way"
      : division.pools.length > 0
        ? "Pools under way"
        : "Not started";
  return (
    <details className="rounded-xl border border-line bg-panel p-3" data-live-division={division.id} style={style}>
      <summary className="min-h-12 cursor-pointer py-2">
        <span className="text-lg font-bold">{division.name}</span>
        <span className="block text-sm text-soft">
          {division.format}. {stage}.
        </span>
      </summary>
      <div className="mt-2 flex flex-col gap-4">
        {division.placings && (
          <div className="text-base">
            <Placings placings={division.placings} final={division.final} />
          </div>
        )}
        {division.bracket && (
          <div>
            <h3 className="text-lg font-bold">Bracket</h3>
            <div className="mt-1">
              <BracketParts bracket={division.bracket} diagram={false} />
            </div>
          </div>
        )}
        {(division.withdrawn ?? []).length > 0 && (
          <p className="text-base text-soft" data-withdrawn>
            Withdrawn: {(division.withdrawn ?? []).map((fighter) => fighter.name).join(", ")}
          </p>
        )}
        {division.pools.map((pool) => (
          <div key={pool.number}>
            <h3 className="text-lg font-bold">
              {pool.name}{" "}
              <span className="text-sm font-normal text-soft">
                Ring {pool.ringNumber}. {poolProgress(pool)}.
              </span>
            </h3>
            <div className="mt-1 text-base">
              <PoolTable
                rows={pool.rows}
                columns={division.columns}
                showClub={false}
                withdrawn={new Set((division.withdrawn ?? []).map((fighter) => fighter.id))}
                caption={`${division.name}, ${pool.name}`}
              />
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

// The followed person in one division: their placing, their path through
// the bracket, and their pool standing with their pool's table.
function FighterInDivision({ item, fighterId }: { item: FighterDivision; fighterId: string }) {
  const picked = new Set([fighterId]);
  const style = useLookStyle(item.id);
  return (
    <section className="card flex flex-col gap-3" data-fighter-division={item.id} style={style}>
      <h2 className="text-2xl font-bold">{item.name}</h2>
      {item.placing && (
        <p className="text-lg">
          <span className={`font-black ${item.placing.place <= 3 ? "text-accent" : ""}`}>{placeText(item.placing)}</span>
          <span className="text-soft">{item.final ? ". Final placing." : ". Provisional until the organiser marks the division final."}</span>
        </p>
      )}
      {item.path.length > 0 && (
        <div>
          <h3 className="text-lg font-bold">
            Bracket{item.seed !== null && <span className="text-base font-normal text-soft"> (seed {item.seed})</span>}
          </h3>
          <ol className="mt-1 flex flex-col gap-1">
            {item.path.map((step) => (
              <li key={step.name} className={`rounded-lg border px-3 py-2 ${step.status === "on" ? "border-accent" : "border-line"}`}>
                <span className={step.outcome === "won" ? "font-bold" : step.outcome === "lost" ? "text-soft" : ""}>{step.line}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {item.pool && (
        <div>
          <h3 className="text-lg font-bold">
            {item.pool.standing}
            <span className="text-sm font-normal text-soft"> {poolProgress(item.pool.pool)}.</span>
          </h3>
          <div className="mt-1 text-base">
            <PoolTable rows={item.pool.pool.rows} columns={item.columns} highlight={picked} showClub={false} caption={item.pool.pool.name} />
          </div>
        </div>
      )}
    </section>
  );
}
