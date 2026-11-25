// Where each match of a bracket is drawn, as a tree: a column per round,
// each match centred between the two matches that feed it, and the lines
// that join them. The drawing itself is src/components/division/Bracket.tsx.
//
// Every size here is in "em", the height of a name, so the same tree is
// drawn at any size by setting the text size around it: large on the
// overview, smaller on the desk and on a phone.
//
// Which match feeds which comes from the bracket model itself (followers
// in tournament/bracket.ts and doubleFollowers in
// tournament/double-elimination.ts), so the losers bracket, whose rounds
// take a drop-in from the winners bracket every other round, is drawn the
// way it is really fought.
//
// No server-only imports: used by pages in the browser.
import type { PublicBracketMatch, PublicBracketRound } from "./public-types";
import { followers } from "./tournament/bracket";
import { doubleFollowers, partKey } from "./tournament/double-elimination";

export const TREE = {
  // One match: a small line on top (ring and status), then a line for each fighter.
  cardWidth: 14,
  cardHeight: 4.4,
  // Between rounds: half for the "]" that joins two matches, half for the
  // line from it to the next match.
  gapX: 2.8,
  // Between the matches of the first column.
  gapY: 0.8,
  // The round names over the columns.
  header: 1.8,
  // The bronze match's own heading, under the tree.
  bronzeHeading: 1.6,
} as const;

export type TreeMetrics = { [K in keyof typeof TREE]: number };

export interface PlacedMatch {
  match: PublicBracketMatch;
  column: number;
  // The card's left edge and top edge, and the middle of its height.
  x: number;
  top: number;
  centre: number;
}

// A line from one round to the next. "fork" is the "]" shape that joins two
// matches and runs on to the match they feed; "line" is a straight line,
// from a match that feeds the next on its own.
// "column" is the column the line leads into.
export type Connector =
  | { kind: "fork"; column: number; x: number; top: number; bottom: number; pocket: number; stem: number }
  | { kind: "line"; column: number; x: number; y: number; length: number };

export interface TreeLayout {
  width: number;
  height: number;
  columns: { name: string; x: number }[];
  matches: PlacedMatch[];
  connectors: Connector[];
  // The bronze match, under the tree in the last column, with the top of
  // its heading.
  bronze: (PlacedMatch & { headingTop: number }) | null;
}

// Only the losers final's link depends on the size of the bracket, and
// nothing follows it inside the losers tree, so any size will do here.
const ANY_SIZE = 2 ** 20;

const keyOf = (match: Pick<PublicBracketMatch, "part" | "round" | "slot">) => partKey(match.part, match.round, match.slot);

// The places a match sends its winner to, from the bracket model.
function nextKeys(match: Pick<PublicBracketMatch, "part" | "round" | "slot">): string[] {
  if (match.part === "winners") return followers(match.round, match.slot);
  // The first key is where the winner goes. (A winners match's second is
  // where its loser drops in the losers bracket: not a line in the tree.)
  return doubleFollowers(ANY_SIZE, match.part, match.round, match.slot).slice(0, 1);
}

// The matches of the round before that feed this one, top first. Two in a
// winners bracket. In a losers bracket, one in a round where losers drop in
// from the winners bracket (the other side comes from there), two in the
// rounds between. The second grand final has the grand final.
export function feedersOf(match: PublicBracketMatch, previous: PublicBracketRound | undefined): PublicBracketMatch[] {
  if (!previous) return [];
  const key = keyOf(match);
  return previous.matches.filter((before) => nextKeys(before).includes(key)).sort((a, b) => a.slot - b.slot);
}

// Where everything goes. "rounds" may be a section of a bigger bracket: a
// match whose feeders are not on the page is stacked under the one before
// it in its column.
//
// "window" draws only some of the columns, first and last counted from 0,
// for a tree too wide for one page. The matches keep the places they have
// in the whole tree, so each window reads as part of the same bracket.
export function layoutTree(
  rounds: readonly PublicBracketRound[],
  bronze: PublicBracketMatch | null,
  metrics: TreeMetrics = TREE,
  window: { from: number; to: number } | null = null,
): TreeLayout {
  const whole = wholeTree(rounds, bronze, metrics);
  if (!window || (window.from <= 0 && window.to >= rounds.length - 1)) return whole;
  const from = Math.max(0, window.from);
  const to = Math.min(rounds.length - 1, window.to);
  const shift = from * (metrics.cardWidth + metrics.gapX);
  const inside = (column: number) => column >= from && column <= to;
  const matches = whole.matches.filter((item) => inside(item.column)).map((item) => ({ ...item, column: item.column - from, x: item.x - shift }));
  const connectors = whole.connectors.filter((item) => item.column > from && item.column <= to).map((item) => ({ ...item, column: item.column - from, x: item.x - shift }));
  const columns = whole.columns.slice(from, to + 1).map((column) => ({ ...column, x: column.x - shift }));
  const placedBronze = whole.bronze && inside(whole.bronze.column) ? { ...whole.bronze, column: whole.bronze.column - from, x: whole.bronze.x - shift } : null;
  return { width: (to - from) * (metrics.cardWidth + metrics.gapX) + metrics.cardWidth, height: whole.height, columns, matches, connectors, bronze: placedBronze };
}

function wholeTree(rounds: readonly PublicBracketRound[], bronze: PublicBracketMatch | null, metrics: TreeMetrics): TreeLayout {
  const step = metrics.cardHeight + metrics.gapY;
  const columnX = (index: number) => index * (metrics.cardWidth + metrics.gapX);
  const placed: PlacedMatch[] = [];
  const connectors: Connector[] = [];
  const centreOf = new Map<string, number>();

  rounds.forEach((round, column) => {
    const x = columnX(column);
    let last = -Infinity;
    for (const match of round.matches) {
      const feeders = column === 0 ? [] : feedersOf(match, rounds[column - 1]).filter((feeder) => centreOf.has(keyOf(feeder)));
      const fed = feeders.map((feeder) => centreOf.get(keyOf(feeder)) as number);
      let centre = fed.length > 0 ? (Math.min(...fed) + Math.max(...fed)) / 2 : last === -Infinity ? metrics.header + metrics.cardHeight / 2 : last + step;
      // Never on top of the card above.
      if (centre < last + step) centre = last + step;
      last = centre;
      centreOf.set(keyOf(match), centre);
      placed.push({ match, column, x, top: centre - metrics.cardHeight / 2, centre });

      const from = x - metrics.gapX;
      if (fed.length >= 2) {
        connectors.push({ kind: "fork", column, x: from, top: Math.min(...fed), bottom: Math.max(...fed), pocket: metrics.gapX / 2, stem: metrics.gapX / 2 });
      } else if (fed.length === 1) {
        connectors.push({ kind: "line", column, x: from, y: fed[0], length: metrics.gapX });
      }
    }
  });

  const columns = rounds.map((round, index) => ({ name: round.name, x: columnX(index) }));
  let bottom = Math.max(metrics.header, ...placed.map((item) => item.top + metrics.cardHeight));
  let placedBronze: TreeLayout["bronze"] = null;
  if (bronze) {
    const column = Math.max(0, rounds.length - 1);
    const lastColumn = placed.filter((item) => item.column === column);
    const under = lastColumn.length > 0 ? Math.max(...lastColumn.map((item) => item.top + metrics.cardHeight)) : metrics.header;
    const headingTop = under + metrics.gapY * 2;
    const top = headingTop + metrics.bronzeHeading;
    placedBronze = { match: bronze, column, x: columnX(column), top, centre: top + metrics.cardHeight / 2, headingTop };
    bottom = Math.max(bottom, top + metrics.cardHeight);
  }
  const width = rounds.length === 0 ? metrics.cardWidth : columnX(rounds.length - 1) + metrics.cardWidth;
  return { width, height: bottom, columns, matches: placed, connectors, bronze: placedBronze };
}
