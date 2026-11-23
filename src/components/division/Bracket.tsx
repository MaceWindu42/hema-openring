// A knockout bracket, drawn two ways from the same data:
//
//   BracketDiagram  the rounds side by side, first round on the left and the
//                   final on the right, for a wide screen. Its type size
//                   comes from the text size around it.
//   BracketList     the rounds one under another, for a phone.
//
// A double elimination bracket is drawn as its parts one after another:
// the winners bracket, the losers bracket, then the grand final and its
// second match (BracketParts).
//
// It only draws. Who is drawn against whom is worked out by
// src/lib/tournament/bracket.ts.
import type { PublicBracket, PublicBracketMatch, PublicBracketRound, PublicBracketSide } from "@/lib/public-types";
import { BRONZE_NAME } from "@/lib/tournament/bracket";
import { NO_MATCH_TEXT } from "@/lib/tournament/words";

function sideText(side: PublicBracketSide): string {
  return side.fighter ? side.fighter.name : (side.from ?? "To be decided");
}

function SideRow({
  side,
  score,
  won,
  lost,
  colour,
  picked,
}: {
  side: PublicBracketSide;
  score: number | null;
  won: boolean;
  lost: boolean;
  colour: "red" | "blue";
  picked: boolean;
}) {
  return (
    <div className={`flex min-w-0 items-center gap-[0.4em] px-[0.5em] py-[0.12em] ${picked ? "bg-raised" : ""}`}>
      <span className={`h-[0.7em] w-[0.28em] shrink-0 rounded-full ${side.fighter ? (colour === "red" ? "dot-red" : "dot-blue") : "bg-line"}`} aria-hidden="true" />
      {side.seed !== null && <span className="digits w-[1.3em] shrink-0 text-right text-[0.7em] text-soft">{side.seed}</span>}
      <span className={`min-w-0 flex-1 truncate ${won ? "font-black" : side.fighter ? "font-semibold" : "italic text-soft"} ${lost ? "text-soft" : ""}`}>{sideText(side)}</span>
      {score !== null && <span className={`digits shrink-0 ${won ? "font-black text-accent" : "text-soft"}`}>{score}</span>}
    </div>
  );
}

export function statusText(match: PublicBracketMatch): string | null {
  if (match.status === "on") return match.ringNumber ? `On now, ring ${match.ringNumber}` : "On now";
  if (match.status === "ready") return match.ringNumber ? `Waiting on ring ${match.ringNumber}` : null;
  if (match.status === "finished" && match.winner === null) return "No winner yet";
  return null;
}

export function MatchBox({ match, highlight, showStatus = true }: { match: PublicBracketMatch; highlight?: string | null; showStatus?: boolean }) {
  const status = showStatus ? statusText(match) : null;
  // The part is left out for the winners bracket, so a single elimination
  // bracket keeps the marks it always had.
  const mark = `${match.part && match.part !== "winners" ? `${match.part}-` : ""}${match.round}-${match.slot}`;
  if (match.status === "bye") {
    // A place nobody will ever reach: both of its feeders were byes.
    if (!match.red.fighter && !match.blue.fighter && match.red.from === NO_MATCH_TEXT) {
      return (
        <div className="shrink-0 overflow-hidden rounded-[0.4em] border border-dashed border-line" data-bracket-match={mark}>
          <p className="px-[0.5em] py-[0.12em] text-[0.7em] italic text-soft">{NO_MATCH_TEXT}</p>
        </div>
      );
    }
    const through = match.red.fighter || match.blue.from === "Bye" ? match.red : match.blue;
    return (
      <div className="shrink-0 overflow-hidden rounded-[0.4em] border border-dashed border-line" data-bracket-match={mark}>
        <SideRow side={through} score={null} won={false} lost={false} colour="red" picked={highlight !== undefined && highlight !== null && through.fighter?.id === highlight} />
        <p className="px-[0.5em] pb-[0.12em] text-[0.7em] text-soft">Bye: straight to the next round</p>
      </div>
    );
  }
  return (
    <div
      className={`shrink-0 overflow-hidden rounded-[0.4em] border bg-panel ${match.status === "on" ? "border-accent" : "border-line"}`}
      data-bracket-match={mark}
    >
      <SideRow
        side={match.red}
        score={match.score ? match.score.red : null}
        won={match.winner === "red"}
        lost={match.winner === "blue"}
        colour="red"
        picked={Boolean(highlight) && match.red.fighter?.id === highlight}
      />
      <div className="border-t border-line" />
      <SideRow
        side={match.blue}
        score={match.score ? match.score.blue : null}
        won={match.winner === "blue"}
        lost={match.winner === "red"}
        colour="blue"
        picked={Boolean(highlight) && match.blue.fighter?.id === highlight}
      />
      {status && <p className={`border-t border-line px-[0.5em] py-[0.05em] text-[0.7em] ${match.status === "on" ? "font-bold text-accent" : "text-soft"}`}>{status}</p>}
    </div>
  );
}

// The rounds side by side. "rounds" may be part of a bigger bracket: each
// round is simply drawn as a column of its matches, spread evenly.
export function BracketDiagram({
  rounds,
  bronze,
  highlight,
  showStatus = true,
}: {
  rounds: PublicBracketRound[];
  bronze: PublicBracketMatch | null;
  highlight?: string | null;
  showStatus?: boolean;
}) {
  return (
    <div className="flex h-full min-h-0 w-full gap-[0.9em]">
      {rounds.map((round, index) => {
        const last = index === rounds.length - 1;
        return (
          <div key={round.round} className="flex min-h-0 min-w-0 flex-1 flex-col">
            <p className="truncate pb-[0.3em] text-[0.8em] font-bold uppercase tracking-wide text-soft">{round.name}</p>
            <div className="flex min-h-0 flex-1 flex-col justify-around gap-[0.35em]">
              {round.matches.map((match) => (
                <MatchBox key={match.slot} match={match} highlight={highlight} showStatus={showStatus} />
              ))}
              {last && bronze && (
                <div>
                  <p className="truncate pb-[0.2em] text-[0.8em] font-bold uppercase tracking-wide text-soft">{BRONZE_NAME}</p>
                  <MatchBox match={bronze} highlight={highlight} showStatus={showStatus} />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// The rounds one under another, latest round first, so the match everyone
// is waiting for is at the top.
export function BracketList({ rounds, bronze, highlight }: { rounds: PublicBracketRound[]; bronze: PublicBracketMatch | null; highlight?: string | null }) {
  const latestFirst = [...rounds].reverse();
  return (
    <div className="flex flex-col gap-3">
      {latestFirst.map((round, index) => (
        <div key={round.round}>
          <h4 className="text-sm font-bold uppercase tracking-wide text-soft">{round.name}</h4>
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            {round.matches.map((match) => (
              <MatchBox key={match.slot} match={match} highlight={highlight} />
            ))}
          </div>
          {index === 0 && bronze && (
            <>
              <h4 className="mt-3 text-sm font-bold uppercase tracking-wide text-soft">{BRONZE_NAME}</h4>
              <div className="mt-1 grid gap-2 sm:grid-cols-2">
                <MatchBox match={bronze} highlight={highlight} />
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

// The height a bracket diagram needs for its first round to be read, in rem.
export function diagramHeight(rounds: PublicBracketRound[]): number {
  const tallest = Math.max(1, ...rounds.map((round) => round.matches.length));
  return Math.max(16, tallest * 5.6 + 3);
}

// The grand final and, while it may be needed, its second match.
export function GrandFinal({ bracket, highlight }: { bracket: PublicBracket; highlight?: string | null }) {
  if (!bracket.grandFinal) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2" data-grand-final>
      <div>
        <h4 className="text-sm font-bold uppercase tracking-wide text-soft">Grand final</h4>
        <div className="mt-1">
          <MatchBox match={bracket.grandFinal} highlight={highlight} />
        </div>
      </div>
      {bracket.reset && (
        <div>
          <h4 className="text-sm font-bold uppercase tracking-wide text-soft">Grand final, second match</h4>
          <div className="mt-1">
            <MatchBox match={bracket.reset} highlight={highlight} />
          </div>
          {bracket.reset.status === "waiting" && !bracket.reset.red.fighter && (
            <p className="mt-1 text-sm text-soft">Only fought if the winner of the losers final wins the grand final.</p>
          )}
        </div>
      )}
    </div>
  );
}

// A whole bracket: as it always was for single elimination, or its parts one
// after another for double elimination. "diagram" draws the rounds side by
// side (for a wide screen), otherwise they are listed (for a phone).
export function BracketParts({ bracket, diagram, highlight }: { bracket: PublicBracket; diagram: boolean; highlight?: string | null }) {
  const draw = (rounds: PublicBracketRound[], bronze: PublicBracketMatch | null) =>
    diagram ? (
      <div style={{ height: `${diagramHeight(rounds)}rem` }}>
        <BracketDiagram rounds={rounds} bronze={bronze} highlight={highlight} />
      </div>
    ) : (
      <BracketList rounds={rounds} bronze={bronze} highlight={highlight} />
    );
  if (bracket.kind !== "double") return draw(bracket.rounds, bracket.bronze);
  return (
    <div className="flex flex-col gap-5" data-double-bracket>
      <section data-bracket-part="winners">
        <h3 className="text-lg font-bold">Winners bracket</h3>
        <p className="text-sm text-soft">Lose here and you drop to the losers bracket.</p>
        <div className="mt-2">{draw(bracket.rounds, null)}</div>
      </section>
      {bracket.losers.length > 0 && (
        <section data-bracket-part="losers">
          <h3 className="text-lg font-bold">Losers bracket</h3>
          <p className="text-sm text-soft">A second loss and you are out.</p>
          <div className="mt-2">{draw(bracket.losers, null)}</div>
        </section>
      )}
      <section data-bracket-part="grandFinal">
        <h3 className="text-lg font-bold">Grand final</h3>
        <div className="mt-2">
          <GrandFinal bracket={bracket} highlight={highlight} />
        </div>
      </section>
    </div>
  );
}
