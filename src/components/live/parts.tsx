"use client";

// Small pieces shared by every tab of the live page: the corner swatch, a
// pair of names, a match that is on, a finished match that opens into its
// scorecard, and the context that gives each division its own corners.
import { createContext, useContext, useState, type CSSProperties, type ReactNode } from "react";
import { matchStateWord, resultParts } from "@/lib/live-view";
import { MATCH_STATE_TONE, STATE_TONE_CLASSES, matchStateOf } from "@/lib/match-state-tone";
import { DEFAULT_LOOK, lookStyle, type Look } from "@/lib/look";
import { clockShown } from "@/lib/overview";
import { lookForDivision, type PublicCurrent, type PublicFighter, type PublicResult, type PublicScorecard, type PublicState } from "@/lib/public-types";
import { formatClock } from "@/lib/scoring/describe";
import { divisionAndStage } from "@/lib/tournament/stage";

// The event's look and each division's, so that every match on the page is
// drawn in its own division's corner colours and names.
export const LooksContext = createContext<Pick<PublicState, "look" | "divisionLooks">>({ look: DEFAULT_LOOK, divisionLooks: [] });

export function useLook(divisionId: string | null | undefined): Look {
  return lookForDivision(useContext(LooksContext), divisionId);
}

export function useLookStyle(divisionId: string | null | undefined): CSSProperties {
  return lookStyle(useLook(divisionId));
}

// A small solid square in a corner's colour, the same everywhere on the
// page. It has a light outline and a dark inner edge, so a black corner and
// a white corner both show on the dark page. A screen reader hears the
// corner's name instead. Put it inside an element that has the look's style.
export function Swatch({ corner, name, size = "md" }: { corner: "red" | "blue"; name: string; size?: "md" | "lg" }) {
  const box = size === "lg" ? "h-4 w-4" : "h-3 w-3";
  return (
    <>
      <span
        aria-hidden="true"
        className={`inline-block ${box} shrink-0 rounded-[3px] align-[-0.05em] ${corner === "red" ? "bg-red" : "bg-blue"} shadow-[inset_0_0_0_1px_rgb(0_0_0/0.45),0_0_0_1.5px_rgb(255_255_255/0.75)]`}
        data-swatch={corner}
      />
      <span className="sr-only">{name} corner: </span>
    </>
  );
}

// A name with its corner's swatch in front.
export function Named({ corner, fighter, divisionId, className = "" }: { corner: "red" | "blue"; fighter: PublicFighter; divisionId?: string; className?: string }) {
  const look = useLook(divisionId);
  return (
    <span className={`inline-flex min-w-0 max-w-full items-baseline gap-1.5 ${className}`}>
      <Swatch corner={corner} name={look[corner].name} />
      <span className="min-w-0 break-words">{fighter.name}</span>
    </span>
  );
}

// "[■] Red name against [■] Blue name".
export function Pair({ match, className = "" }: { match: { red: PublicFighter; blue: PublicFighter; divisionId?: string }; className?: string }) {
  const style = useLookStyle(match.divisionId);
  return (
    <span className={`flex flex-wrap items-baseline gap-x-1.5 break-words text-base font-semibold leading-snug ${className}`} style={style}>
      <Named corner="red" fighter={match.red} divisionId={match.divisionId} />
      <span className="font-normal text-soft">against</span>
      <Named corner="blue" fighter={match.blue} divisionId={match.divisionId} />
    </span>
  );
}

// One fighter's line in a match that is on: swatch, name, club, big score.
function ScoreLine({ corner, fighter, score, divisionId }: { corner: "red" | "blue"; fighter: PublicFighter; score: number | null; divisionId: string }) {
  const look = useLook(divisionId);
  return (
    <div className="flex items-center gap-3 border-t border-line py-2 first:border-t-0">
      <Swatch corner={corner} name={look[corner].name} size="lg" />
      <p className="min-w-0 flex-1">
        <span className="block break-words text-lg font-bold leading-tight">{fighter.name}</span>
        {fighter.club && <span className="block break-words text-sm text-soft">{fighter.club}</span>}
      </p>
      {score !== null && <p className="digits text-5xl font-black leading-none">{score}</p>}
    </div>
  );
}

// A match that is on, or that the rules have just ended: both fighters with
// their scores, and the clock or how it stands. "over" replaces the clock
// with the words for a result waiting to be confirmed.
export function LiveMatch({
  match,
  serverNow,
  connected,
  over = null,
}: {
  match: PublicCurrent;
  serverNow: number;
  connected: boolean;
  over?: string | null;
}) {
  const style = useLookStyle(match.divisionId);
  const shown = clockShown(match, serverNow);
  const word = matchStateWord(match, shown.timeUp);
  // The same colour for each state as on every other screen: a medical
  // hold is blue, sudden death yellow.
  const stateKey = matchStateOf({ onHold: match.onHold, phase: match.phase, timeUp: shown.timeUp });
  return (
    <div style={style}>
      <ScoreLine corner="red" fighter={match.red} score={connected ? match.score.red : null} divisionId={match.divisionId} />
      <ScoreLine corner="blue" fighter={match.blue} score={connected ? match.score.blue : null} divisionId={match.divisionId} />
      {!connected ? (
        <p className="mt-2 rounded-lg bg-warn px-3 py-1 font-bold text-black">Not connected: the score will show again shortly</p>
      ) : over ? (
        <p className="mt-2 rounded-lg bg-accent-soft px-3 py-2 text-base font-semibold text-accent" data-match-over>
          {over}
        </p>
      ) : (
        <p className="mt-2 flex flex-wrap items-baseline gap-x-3">
          <span className="digits text-3xl font-black">{formatClock(shown.ms)}</span>
          <span className="text-base text-soft">{match.timeLimitMs === null ? "so far" : "left"}</span>
          {word ? (
            <span className={`rounded-lg px-2 py-0.5 text-base font-bold ${STATE_TONE_CLASSES[stateKey ? MATCH_STATE_TONE[stateKey] : "accent"].band}`} data-state={stateKey ?? undefined}>
              {word}
            </span>
          ) : (
            !match.clock.running && <span className="text-base text-soft">Clock stopped</span>
          )}
        </p>
      )}
    </div>
  );
}

// A finished match in a few words, with a swatch before each name.
export function ResultLine({ result }: { result: PublicResult }) {
  const parts = resultParts(result);
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5 text-base font-semibold leading-snug">
      <Named corner={parts.first} fighter={result[parts.first]} divisionId={result.divisionId} />
      <span className="font-normal text-soft">{parts.verb}</span>
      <Named corner={parts.second} fighter={result[parts.second]} divisionId={result.divisionId} />
      {parts.after && <span className="digits font-bold">{parts.after}</span>}
      {parts.tag && <span className="rounded-md bg-raised px-1.5 text-sm font-semibold text-accent">{parts.tag}</span>}
    </span>
  );
}

// A finished match. Tapping it opens its scorecard: how it ended and every
// exchange in order, asked for from the server only when wanted.
export function ResultRow({ result, lead }: { result: PublicResult; lead?: string }) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<PublicScorecard | null>(null);
  const [failed, setFailed] = useState(false);
  const style = useLookStyle(result.divisionId);
  const look = useLook(result.divisionId);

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
      {/* The whole card opens its scorecard. The plus at the right says so, as
          on every folded part of the app, instead of a line of words under
          every result. */}
      <button type="button" className="flex min-h-12 w-full items-center gap-3 p-3 text-left" aria-expanded={open} onClick={toggle}>
        <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
          {lead && <span className="text-base font-bold text-accent">{lead}</span>}
          <ResultLine result={result} />
          <span className="text-sm text-soft">
            Ring {result.ringNumber}. {divisionAndStage(result.division, result.stage)}.
          </span>
        </span>
        <span className="sr-only">{open ? "Hide the scorecard" : "Show the scorecard"}</span>
        <span className={`shrink-0 text-2xl leading-none text-soft transition-transform ${open ? "rotate-45" : ""}`} aria-hidden="true">
          +
        </span>
      </button>
      {open && (
        <div className="border-t border-line p-3" data-scorecard>
          {failed && <p className="text-base text-warn">The scorecard could not be loaded. Tap again to try once more.</p>}
          {!failed && !card && <p className="text-base text-soft">Loading the scorecard.</p>}
          {card && (
            <>
              <div className="grid grid-cols-2 gap-2">
                {(["red", "blue"] as const).map((corner) => (
                  <div key={corner} className="min-w-0 rounded-lg border border-line bg-raised p-2">
                    <p className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-label">
                      <Swatch corner={corner} name={look[corner].name} />
                      {look[corner].name}
                      {card.result.winner === corner ? ": winner" : ""}
                    </p>
                    <p className="break-words font-bold">{card.result[corner].name}</p>
                    {/* A forfeit has no score: say so instead of two big zeros. */}
                    {card.result.reason === "forfeit" ? (
                      <p className="mt-1 text-base font-semibold text-soft" data-forfeit>
                        {card.result.winner === corner ? "Won by forfeit" : "Forfeited"}
                      </p>
                    ) : (
                      <p className="digits text-3xl font-black">{card.result.score[corner]}</p>
                    )}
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

// A card for one ring or one division.
export function Panel({ children, className = "", style, ...data }: { children: ReactNode; className?: string; style?: CSSProperties } & Record<`data-${string}`, string | number | boolean | undefined>) {
  return (
    <div className={`rounded-xl border border-line bg-panel p-3 sm:p-4 ${className}`} style={style} {...data}>
      {children}
    </div>
  );
}

// A quiet line for a tab with nothing to show.
export function Quiet({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-3 text-base text-soft">{children}</p>;
}
