"use client";

// A knockout bracket drawn as a tree: a column per round, each match centred
// between the two that feed it, joined by "]" lines, the round names on top
// and the bronze match underneath. The same drawing is used everywhere:
//
//   BracketTree   the tree itself. Every size is in "em", so it is drawn as
//                 large as the text size around it: the overview sets that
//                 from the room it has, the desk and the live page use their
//                 own.
//   BracketParts  a whole bracket for the desk and the live page: the tree
//                 in a box of its own that scrolls sideways, with buttons to
//                 go a round back or on on a phone. A double elimination
//                 bracket is the winners bracket, the losers bracket, then
//                 the grand final and its second match.
//
// Where each match goes is worked out in src/lib/bracket-tree.ts, and who is
// drawn against whom in src/lib/tournament/bracket.ts. The two lines of a
// match are its upper and lower place in the bracket, drawn in the first and
// second corner's colours (see look.ts and lookStyle).
import { useRef, type CSSProperties } from "react";
import { TREE, layoutTree, type PlacedMatch } from "@/lib/bracket-tree";
import type { PublicBracket, PublicBracketMatch, PublicBracketRound, PublicBracketSide } from "@/lib/public-types";
import { BRONZE_NAME } from "@/lib/tournament/bracket";
import { NO_MATCH_TEXT } from "@/lib/tournament/words";

const em = (value: number) => `${value}em`;
// The round names and the bronze heading are drawn at this share of the
// tree's text size, so their own "em" is smaller by the same share.
const SMALL = 0.7;
const small = (value: number) => em(value / SMALL);

function sideText(side: PublicBracketSide): string {
  return side.fighter ? side.fighter.name : (side.from ?? "To be decided");
}

// The small line on top of a match: its ring, and a chip for how it stands.
function statusOf(match: PublicBracketMatch): { where: string; chip: string | null; tone: "on" | "done" | "quiet" } {
  const where = match.ringNumber ? `Ring ${match.ringNumber}` : "";
  if (match.status === "on") return { where, chip: "On now", tone: "on" };
  if (match.status === "finished") return { where: "", chip: match.winner === null ? "No winner yet" : "Finished", tone: "done" };
  if (match.status === "bye") return { where: "", chip: "Bye", tone: "quiet" };
  if (match.status === "ready") return { where, chip: where ? "Next" : null, tone: "quiet" };
  return { where: "", chip: null, tone: "quiet" };
}

function SideRow({
  side,
  score,
  won,
  lost,
  corner,
  picked,
}: {
  side: PublicBracketSide;
  score: number | null;
  won: boolean;
  lost: boolean;
  corner: "red" | "blue";
  picked: boolean;
}) {
  const known = side.fighter !== null;
  return (
    <div
      className={`flex min-h-0 min-w-0 flex-1 items-center gap-[0.4em] pr-[0.5em] ${picked ? "bg-raised" : ""} ${lost ? "opacity-45" : ""}`}
      data-side={corner}
      data-won={won || undefined}
    >
      <span className={`h-full w-[0.22em] shrink-0 ${known ? (corner === "red" ? "dot-red" : "dot-blue") : "bg-line"}`} aria-hidden="true" />
      {side.seed !== null && known && <span className="digits w-[1.2em] shrink-0 text-right text-[0.62em] text-faint">{side.seed}</span>}
      <span className={`min-w-0 flex-1 truncate ${known ? (won ? "font-black" : "font-semibold") : "text-[0.78em] italic text-faint"} ${picked ? "text-accent" : ""}`}>
        {sideText(side)}
      </span>
      {won && (
        <span className="shrink-0 text-[0.55em] text-accent" aria-label="Winner">
          {"◀"}
        </span>
      )}
      {score !== null && <span className={`digits w-[1.3em] shrink-0 text-right ${won ? "font-black text-accent" : "text-soft"}`}>{score}</span>}
    </div>
  );
}

// One match, at a fixed size so the tree's lines meet it.
export function MatchCard({ match, highlight, style }: { match: PublicBracketMatch; highlight?: string | null; style?: CSSProperties }) {
  const mark = `${match.part && match.part !== "winners" ? `${match.part}-` : ""}${match.round}-${match.slot}`;
  const status = statusOf(match);
  const picked = (side: PublicBracketSide) => Boolean(highlight) && side.fighter?.id === highlight;
  const frame = `absolute flex flex-col overflow-hidden rounded-[0.45em] ${
    match.status === "on"
      ? "border-[0.12em] border-accent bg-panel shadow-[0_0_0_0.25em_var(--color-accent-soft)]"
      : match.status === "bye"
        ? "border border-dashed border-line"
        : "border border-line bg-panel"
  }`;
  const top = (
    <div className="flex h-[2.1em] shrink-0 items-center justify-between gap-[0.4em] px-[0.6em] text-[0.62em] leading-none">
      <span className={`truncate ${status.tone === "on" ? "font-bold text-accent" : "text-faint"}`}>{status.where}</span>
      {status.chip && (
        <span
          className={`shrink-0 rounded-full px-[0.6em] py-[0.2em] font-bold ${
            status.tone === "on" ? "bg-accent text-black" : status.tone === "done" ? "bg-raised text-soft" : "border border-line text-faint"
          }`}
        >
          {status.chip}
        </span>
      )}
    </div>
  );
  if (match.status === "bye") {
    // A place nobody will ever reach: both of its feeders were byes.
    if (!match.red.fighter && !match.blue.fighter && match.red.from === NO_MATCH_TEXT) {
      return (
        <div className={frame} style={style} data-bracket-match={mark}>
          {top}
          <p className="flex flex-1 items-center px-[0.6em] text-[0.75em] italic text-faint">{NO_MATCH_TEXT}</p>
        </div>
      );
    }
    const through = match.red.fighter || match.blue.from === "Bye" ? match.red : match.blue;
    return (
      <div className={frame} style={style} data-bracket-match={mark}>
        {top}
        <SideRow side={through} score={null} won={false} lost={false} corner={through === match.red ? "red" : "blue"} picked={picked(through)} />
        <p className="flex flex-1 items-center px-[0.6em] text-[0.7em] text-faint">Straight to the next round</p>
      </div>
    );
  }
  return (
    <div className={frame} style={style} data-bracket-match={mark} data-status={match.status}>
      {top}
      <SideRow side={match.red} score={match.score ? match.score.red : null} won={match.winner === "red"} lost={match.winner === "blue"} corner="red" picked={picked(match.red)} />
      <div className="mx-[0.4em] border-t border-line" />
      <SideRow side={match.blue} score={match.score ? match.score.blue : null} won={match.winner === "blue"} lost={match.winner === "red"} corner="blue" picked={picked(match.blue)} />
    </div>
  );
}

// The tree, at the size of the text around it. Its own width and height are
// set in em: a page that wants it to fill a space works the text size out
// from treeSize.
export function BracketTree({
  rounds,
  bronze,
  highlight,
  window = null,
}: {
  rounds: PublicBracketRound[];
  bronze: PublicBracketMatch | null;
  highlight?: string | null;
  // Only some of the columns (see layoutTree).
  window?: { from: number; to: number } | null;
}) {
  const layout = layoutTree(rounds, bronze, TREE, window);
  const line = "max(1px, 0.09em)";
  const card = (item: PlacedMatch) => ({ left: em(item.x), top: em(item.top), width: em(TREE.cardWidth), height: em(TREE.cardHeight) });
  return (
    <div className="relative shrink-0" style={{ width: em(layout.width), height: em(layout.height) }} data-bracket-tree>
      {layout.columns.map((column) => (
        <p
          key={column.x}
          className="absolute top-0 truncate font-bold uppercase tracking-wider text-soft"
          style={{ fontSize: em(SMALL), left: small(column.x), width: small(TREE.cardWidth), lineHeight: small(TREE.header - 0.4) }}
        >
          {column.name}
        </p>
      ))}
      {layout.connectors.map((connector, index) =>
        connector.kind === "fork" ? (
          <div key={index} aria-hidden="true">
            <div
              className="absolute rounded-r-[0.5em] border-line"
              style={{
                left: em(connector.x),
                top: em(connector.top),
                width: em(connector.pocket),
                height: em(connector.bottom - connector.top),
                borderStyle: "solid",
                borderWidth: `${line} ${line} ${line} 0`,
              }}
            />
            <div
              className="absolute bg-line"
              style={{ left: em(connector.x + connector.pocket), top: `calc(${em((connector.top + connector.bottom) / 2)} - ${line} / 2)`, width: em(connector.stem), height: line }}
            />
          </div>
        ) : (
          <div
            key={index}
            aria-hidden="true"
            className="absolute bg-line"
            style={{ left: em(connector.x), top: `calc(${em(connector.y)} - ${line} / 2)`, width: em(connector.length), height: line }}
          />
        ),
      )}
      {layout.matches.map((item) => (
        <MatchCard key={`${item.match.part}-${item.match.round}-${item.match.slot}`} match={item.match} highlight={highlight} style={card(item)} />
      ))}
      {layout.bronze && (
        <>
          <p
            className="absolute truncate font-bold uppercase tracking-wider text-soft"
            style={{ fontSize: em(SMALL), left: small(layout.bronze.x), top: small(layout.bronze.headingTop), width: small(TREE.cardWidth) }}
          >
            {BRONZE_NAME}
          </p>
          <MatchCard match={layout.bronze.match} highlight={highlight} style={card(layout.bronze)} />
        </>
      )}
    </div>
  );
}

// How big a tree is, in em, for a page that sizes the text to fit it.
export function treeSize(rounds: PublicBracketRound[], bronze: PublicBracketMatch | null, window: { from: number; to: number } | null = null): { width: number; height: number } {
  const layout = layoutTree(rounds, bronze, TREE, window);
  return { width: layout.width, height: layout.height };
}

// A tree in a box of its own that scrolls sideways when it is wider than
// the page. On a phone, two buttons move it a round back or on.
function ScrollingTree({ rounds, bronze, highlight, label }: { rounds: PublicBracketRound[]; bronze: PublicBracketMatch | null; highlight?: string | null; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const move = (direction: -1 | 1) => {
    const element = box.current;
    if (!element) return;
    const size = parseFloat(getComputedStyle(element).fontSize) || 16;
    element.scrollBy({ left: direction * (TREE.cardWidth + TREE.gapX) * size, behavior: "smooth" });
  };
  return (
    <div className="min-w-0">
      {rounds.length > 1 && (
        <div className="mb-2 flex justify-between gap-2 md:hidden">
          <button type="button" className="btn btn-small" onClick={() => move(-1)}>
            Earlier rounds
          </button>
          <button type="button" className="btn btn-small" onClick={() => move(1)}>
            Later rounds
          </button>
        </div>
      )}
      <div ref={box} className="overflow-x-auto rounded-xl border border-line bg-ink/40 p-3" role="region" aria-label={label} tabIndex={0}>
        <BracketTree rounds={rounds} bronze={bronze} highlight={highlight} />
      </div>
    </div>
  );
}

// A whole bracket, for the desk and the live page. "diagram" is no longer
// needed: the tree is drawn the same way on every screen, and scrolls on a
// narrow one.
export function BracketParts({ bracket, highlight }: { bracket: PublicBracket; diagram?: boolean; highlight?: string | null }) {
  if (bracket.kind !== "double") return <ScrollingTree rounds={bracket.rounds} bronze={bracket.bronze} highlight={highlight} label="Bracket" />;
  const grand: PublicBracketRound[] = [];
  if (bracket.grandFinal) grand.push({ round: 1, name: "Grand final", matches: [bracket.grandFinal] });
  if (bracket.reset) grand.push({ round: 0, name: "If needed", matches: [bracket.reset] });
  return (
    <div className="flex flex-col gap-5" data-double-bracket>
      <section data-bracket-part="winners">
        <h3 className="text-lg font-bold">Winners bracket</h3>
        <p className="text-sm text-soft">Lose here and you drop to the losers bracket.</p>
        <div className="mt-2">
          <ScrollingTree rounds={bracket.rounds} bronze={null} highlight={highlight} label="Winners bracket" />
        </div>
      </section>
      {bracket.losers.length > 0 && (
        <section data-bracket-part="losers">
          <h3 className="text-lg font-bold">Losers bracket</h3>
          <p className="text-sm text-soft">A second loss and you are out.</p>
          <div className="mt-2">
            <ScrollingTree rounds={bracket.losers} bronze={null} highlight={highlight} label="Losers bracket" />
          </div>
        </section>
      )}
      {grand.length > 0 && (
        <section data-bracket-part="grandFinal" data-grand-final>
          <h3 className="text-lg font-bold">Grand final</h3>
          {bracket.reset?.status === "waiting" && !bracket.reset.red.fighter && (
            <p className="text-sm text-soft">The second match is only fought if the winner of the losers final wins the grand final.</p>
          )}
          <div className="mt-2">
            <ScrollingTree rounds={grand} bronze={null} highlight={highlight} label="Grand final" />
          </div>
        </section>
      )}
    </div>
  );
}
