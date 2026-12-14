// What the overview screen shows, worked out from the public picture of the
// event. Everything here is a plain function of that picture and the time,
// so the screen itself only has to draw the answer, and all of it can be
// tested without a browser.
//
// No server-only imports: this runs in the browser.
import { todaysDivisions } from "./public-days";
import { EVERYTHING, type OverviewView } from "./overview-view";
import { formatClock } from "./scoring/describe";
import type { FinishReason } from "./scoring/score";
import { sectionsOfFirstRound } from "./tournament/bracket-rings";
import type {
  PublicBracket,
  PublicBracketMatch,
  PublicBracketRound,
  PublicCurrent,
  PublicDivision,
  PublicFighter,
  PublicPlacing,
  PublicPool,
  PublicResult,
  PublicRing,
  PublicState,
  PublicWaiting,
} from "./public-types";

// ---------------------------------------------------------------------------
// The rings page: one compact tile per ring
// ---------------------------------------------------------------------------

// A ring with nothing left to fight keeps its last result on its tile this
// long, so the result is not wiped the moment it is confirmed. After that
// the ring is idle.
export const RESULT_LINGER_MS = 3 * 60 * 1000;

// A ring between matches shows the result just confirmed this long, then
// the pair to fight next as the main thing on its tile. The next pair is on
// the tile all along, in the small lines underneath.
export const JUST_FINISHED_MS = 30_000;

// The most small lines under a tile's main content: "Next", "Then", and
// "Later" for the rest. A tile shows two, or more when it has the room
// (see TileLayout.lines).
export const TILE_LINES = 4;

// What fills most of a ring's tile.
export type TileMain =
  // A match under way: the biggest thing on the tile.
  | { kind: "live"; match: PublicCurrent }
  // The result just confirmed, for a short while.
  | { kind: "finished"; result: PublicResult }
  // The pair to fight next, who should be getting ready.
  | { kind: "next"; match: PublicCurrent }
  // Matches are waiting, but none can start: why, in match.waitingFor.
  | { kind: "held"; match: PublicWaiting };

export interface TileLine {
  label: "Next" | "Then" | "Later";
  match: PublicCurrent | PublicWaiting;
}

export interface RingTile {
  number: number;
  connected: boolean | null;
  main: TileMain;
  // The pairs after the main content, in the order the ring will fight
  // them: the same pairs a ring's own screens show on deck.
  lines: TileLine[];
  // A pair that is being passed over for now, and why, as in "Waiting for
  // Rowan Pike, fighting on ring 2". Null when none is (or when the main
  // content already says so).
  held: string | null;
  // Bracket matches still to be made on this ring, by stage name, so a ring
  // fighting a semi-final does not say it has nothing more to come.
  toCome: string[];
}

// The pairs that could start next on a ring, in order. The server has
// already worked the ring out with pickCurrent and marked every match it is
// passing over (busy elsewhere, resting, or sent to the gear table) with
// "waitingFor", so these are the matches pickOnDeck would offer.
function startable(ring: PublicRing): PublicWaiting[] {
  return ring.waiting.filter((match) => !match.waitingFor);
}

// One ring's tile at "now" (server time), or null when the ring is idle:
// nothing on, nothing waiting, and no result in the last few minutes.
export function ringTile(ring: PublicRing, now: number): RingTile | null {
  const current = ring.current;
  const last = ring.lastResult;
  const sinceLast = last ? now - last.finishedAt : Infinity;
  const open = startable(ring);
  const firstHeld = ring.waiting.find((match) => match.waitingFor) ?? null;
  const label = (index: number): TileLine["label"] => (index === 0 ? "Next" : index === 1 ? "Then" : "Later");
  const lines = (pairs: (PublicCurrent | PublicWaiting)[], first: number): TileLine[] =>
    pairs.slice(0, TILE_LINES).map((match, index) => ({ label: label(index + first), match }));
  const tile = (main: TileMain, upcoming: (PublicCurrent | PublicWaiting)[], first: number): RingTile => ({
    number: ring.number,
    connected: ring.connected,
    main,
    lines: lines(upcoming, first),
    held: main.kind === "held" ? null : (firstHeld?.waitingFor ?? null),
    toCome: ring.toCome ?? [],
  });

  if (current?.started) return tile({ kind: "live", match: current }, open, 0);
  // A final call is urgent: it goes straight to the pair being called.
  if (last && sinceLast < JUST_FINISHED_MS && !current?.call) {
    return tile({ kind: "finished", result: last }, current ? [current, ...open] : open, 0);
  }
  if (current) return tile({ kind: "next", match: current }, open, 1);
  if (ring.waiting.length > 0) return tile({ kind: "held", match: ring.waiting[0] }, [], 0);
  if (last && sinceLast < RESULT_LINGER_MS) return tile({ kind: "finished", result: last }, [], 0);
  return null;
}

// The pair due to fight next on a ring, for the "Who goes where" strip: the
// pair about to start, or the pair on deck while a match is under way.
export interface DueNext {
  ringNumber: number;
  red: PublicFighter;
  blue: PublicFighter;
}

export function dueNext(ring: PublicRing): DueNext | null {
  const pair = ring.current && !ring.current.started ? ring.current : ring.current?.started ? (startable(ring)[0] ?? null) : null;
  return pair ? { ringNumber: ring.number, red: pair.red, blue: pair.blue } : null;
}

// Why a pair waits, short enough for one line of a small tile, with the
// part that matters first: "Wren Cindershaw is on ring 7", "Marit Solberg
// is resting". Anything else ("Waiting for Rowan Pike") is kept as it is.
// A name made short for a small line on a small tile: the first letter of
// the first name and the rest whole, "K. Embergate". One word stays as it is.
export function shortName(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length < 2) return name.trim();
  return `${words[0].charAt(0)}. ${words.slice(1).join(" ")}`;
}

export function heldShort(text: string): string {
  const busy = /^Waiting for (.+), fighting on ring (\d+)$/.exec(text);
  if (busy) return `${busy[1]} is on ring ${busy[2]}`;
  const resting = /^Waiting for (.+), resting between fights$/.exec(text);
  if (resting) return `${resting[1]} is resting`;
  const gear = /^Waiting for (.+), who needs the gear check at the ring$/.exec(text);
  if (gear) return `${gear[1]}: gear check`;
  return text;
}

// "Ring 4", "Rings 4 and 7", "Rings 4 to 20", "Rings 1, 3 and 5 to 9".
export function ringList(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  if (sorted.length === 0) return "";
  if (sorted.length === 1) return `Ring ${sorted[0]}`;
  const runs: string[] = [];
  for (let index = 0; index < sorted.length; ) {
    let end = index;
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end++;
    if (end - index >= 2) runs.push(`${sorted[index]} to ${sorted[end]}`);
    else for (let each = index; each <= end; each++) runs.push(String(sorted[each]));
    index = end + 1;
  }
  return `Rings ${runs.length === 1 ? runs[0] : `${runs.slice(0, -1).join(", ")} and ${runs[runs.length - 1]}`}`;
}

// ---------------------------------------------------------------------------
// Laying the tiles out
// ---------------------------------------------------------------------------
//
// Sizes are in pixels on a 1080p screen. The page scales as a whole with
// the screen, so the same choice reads the same on a 720p TV.

// The room for the page under the header.
export const PAGE_AREA = { width: 1888, height: 970 };
// The smallest tile a match under way reads well in from across a hall:
// names about 36 pixels high, the score larger, small text about 24. At
// this size a tile has room for its heading on two lines, a chip, both
// names and two small lines, but not the clubs.
export const TILE_SIZE = { width: 440, height: 290 };
export const TILE_GAP = 16;
// One of the small lines on a tile, for working out how many fit.
export const TILE_LINE_HEIGHT = 34;
// The room both clubs take under the names.
export const TILE_CLUBS_HEIGHT = 56;
// The "Who goes where" strip: a heading, then four pairs to a line.
export const STRIP_PER_LINE = 4;
export const STRIP_LINE_HEIGHT = 44;
export const STRIP_HEADING = 74;
// The quiet line naming the idle rings.
export const IDLE_LINE_HEIGHT = 56;

// How much an empty place counts against a grid, as a share of its size.
const EMPTY_PLACE_COST = 0.5;

export interface TileLayout {
  columns: number;
  rows: number;
  // How much larger than TILE_SIZE each tile is drawn: 1 is the smallest
  // that reads well.
  scale: number;
  // How many small lines each tile has room for, 2 to TILE_LINES.
  lines: number;
  // Whether the clubs fit under the names.
  clubs: boolean;
  // Whether each small line may take two lines, so whole names fit.
  wrap: boolean;
}

// What a tile of this size (in TILE_SIZE units) has room for beyond the
// smallest: first the clubs, then more small lines, then room for each of
// those to take two lines.
export function tileRoom(spare: number): Pick<TileLayout, "lines" | "clubs" | "wrap"> {
  const clubs = spare >= TILE_CLUBS_HEIGHT;
  let left = spare - (clubs ? TILE_CLUBS_HEIGHT : 0);
  const lines = Math.min(TILE_LINES, 2 + Math.max(0, Math.floor(left / TILE_LINE_HEIGHT)));
  left -= (lines - 2) * TILE_LINE_HEIGHT;
  return { lines, clubs, wrap: left >= lines * TILE_LINE_HEIGHT };
}

// The grid that draws "count" tiles largest in an area: every choice of
// columns is tried, and the one whose tiles can be drawn largest wins. An
// empty place in the grid counts against it, so three rings sit
// in a row rather than two by two with a gap. Two equally good grids: the
// one with fewer columns.
export function tileLayout(count: number, area: { width: number; height: number } = PAGE_AREA): TileLayout {
  let best: TileLayout & { worth: number } = { columns: 1, rows: 1, scale: 0, lines: 2, clubs: false, wrap: false, worth: -1 };
  const n = Math.max(1, count);
  for (let columns = 1; columns <= n; columns++) {
    const rows = Math.ceil(n / columns);
    const width = (area.width - TILE_GAP * (columns - 1)) / columns;
    const height = (area.height - TILE_GAP * (rows - 1)) / rows;
    const scale = Math.min(width / TILE_SIZE.width, height / TILE_SIZE.height);
    const empty = columns * rows - n;
    const worth = scale * (1 - (EMPTY_PLACE_COST * empty) / n);
    if (worth > best.worth + 1e-9) {
      const spare = height / Math.max(scale, 1e-9) - TILE_SIZE.height;
      best = { columns, rows, scale, ...tileRoom(spare), worth };
    }
  }
  return { columns: best.columns, rows: best.rows, scale: best.scale, lines: best.lines, clubs: best.clubs, wrap: best.wrap };
}

// The most tiles one page holds with every tile at least TILE_SIZE. Twelve
// on a 1080p screen (four by three). Never fewer than one.
export function tilesPerPage(area: { width: number; height: number } = PAGE_AREA): number {
  let most = 1;
  for (let count = 1; count <= 99; count++) if (tileLayout(count, area).scale >= 1) most = count;
  return most;
}

// The height the strip takes for this many pairs.
export function stripHeight(pairs: number): number {
  return pairs === 0 ? 0 : TILE_GAP + STRIP_HEADING + STRIP_LINE_HEIGHT * Math.ceil(pairs / STRIP_PER_LINE);
}

// ---------------------------------------------------------------------------
// The pages the screen rotates through
// ---------------------------------------------------------------------------

// A pool's card on a pools page.
export interface PoolCard extends PublicPool {
  // People in a match of this pool that is under way now.
  fighting: string[];
  // Every match of the pool is fought.
  finished: boolean;
  // Who goes on to the bracket from this pool, once it is finished and the
  // division takes the same number from each pool. Null otherwise.
  advancing: string[] | null;
  // True when two people are level across the cut, so the desk settles
  // who goes on.
  levelAtCut: boolean;
  // People in the table who withdrew after the draw, marked "Withdrawn"
  // (never with the reason). They do not go on.
  withdrawn: string[];
}

// One page of the rotation. To add a kind of page: add the kind here, a
// function that makes its pages to PAGE_MAKERS below, and a way to draw it
// on the overview screen.
export type OverviewPage =
  | {
      kind: "rings";
      key: string;
      tiles: RingTile[];
      layout: TileLayout;
      // Everyone due next on every ring the screen follows, or null when
      // there is no room for it.
      strip: DueNext[] | null;
      // Rings with nothing on, nothing waiting and no recent result.
      idle: number[];
    }
  // Some of a division's pools.
  | {
      kind: "pools";
      key: string;
      division: string;
      divisionId: string;
      part: string | null;
      // True for the final pool of "Pools, then a final pool".
      final?: boolean;
      columns: PublicDivision["columns"];
      pools: PoolCard[];
      // The cards in columns, left to right, each column top to bottom.
      stacks: PoolCard[][];
      // Whether each row has the club under the name. Left out when that
      // would need more pages.
      clubs: boolean;
      // One pool too big for the page: its card fills the page and its
      // text shrinks to fit.
      squeeze: boolean;
    }
  // A division's bracket, or one section of a big one.
  | {
      kind: "bracket";
      key: string;
      division: string;
      divisionId: string;
      // Which section of the bracket this is (see bracketSections), and the
      // ring that runs it, or null when it is the whole bracket over
      // several rings.
      section: string;
      ringNumber: number | null;
      part: string | null;
      rounds: PublicBracketRound[];
      bronze: PublicBracketMatch | null;
      // Some of the rounds only, for a section too wide for one page.
      window: TreeWindow | null;
      // The first three places, once they are known, and whether they are final.
      podium: PublicPlacing[] | null;
      final: boolean;
    };

// Splits a list into pages of at most "size", as evenly as it can: ten rings
// make two pages of five, not a page of nine and a page of one.
export function intoPages<T>(items: readonly T[], size: number): T[][] {
  if (items.length === 0) return [];
  const pageCount = Math.ceil(items.length / Math.max(1, size));
  const each = Math.ceil(items.length / pageCount);
  const pages: T[][] = [];
  for (let start = 0; start < items.length; start += each) pages.push(items.slice(start, start + each));
  return pages;
}

type PageMaker = (state: PublicState, now: number) => OverviewPage[];

// Every ring with something on, waiting or just finished, as tiles, as
// many to a page as stay readable, and the "Who goes where" strip on each
// page that has room for it.
const ringPages: PageMaker = (state, now) => {
  const tiles: RingTile[] = [];
  const idle: number[] = [];
  for (const ring of state.rings) {
    const tile = ringTile(ring, now);
    if (tile) tiles.push(tile);
    else idle.push(ring.number);
  }
  if (tiles.length === 0) return [];
  const area = { ...PAGE_AREA, height: PAGE_AREA.height - (idle.length > 0 ? IDLE_LINE_HEIGHT : 0) };
  const due = state.rings.map(dueNext).filter((item): item is DueNext => item !== null);
  return intoPages(tiles, tilesPerPage(area)).map((group) => {
    const withStrip = due.length > 0 ? tileLayout(group.length, { ...area, height: area.height - stripHeight(due.length) }) : null;
    const strip = withStrip !== null && withStrip.scale >= 1;
    return {
      kind: "rings",
      key: `rings-${group.map((tile) => tile.number).join("-")}`,
      tiles: group,
      layout: strip && withStrip ? withStrip : tileLayout(group.length, area),
      strip: strip ? due : null,
      idle,
    };
  });
};

// ---------------------------------------------------------------------------
// Pools and brackets
// ---------------------------------------------------------------------------

// A division that has been marked final stays in the rotation this long, so
// people can read the result.
export const FINAL_LINGER_MS = 10 * 60 * 1000;

// A pool card on a 1080p screen, in pixels: never narrower than minWidth,
// and as tall as its heading (name, progress, column headings) and one row
// per person, a taller row when the club is shown under the name. Names
// are 34 pixels high and clubs and headings 29, the TV's caption size, so
// a card needs about 900 pixels for a long name beside its numbers. The
// page title takes the rest of the page.
export const POOL_CARD = { minWidth: 900, heading: 146, row: 48, rowWithClub: 80 };
export const POOL_PAGE_TITLE = 60;
// How many columns of cards a page has room for: two on a 1080p TV, each
// holding two pools of up to six people.
export const POOL_COLUMNS = Math.max(1, Math.floor((PAGE_AREA.width + TILE_GAP) / (POOL_CARD.minWidth + TILE_GAP)));
const POOL_AREA_HEIGHT = PAGE_AREA.height - POOL_PAGE_TITLE;

export function poolCardHeight(people: number, clubs: boolean): number {
  return POOL_CARD.heading + Math.max(1, people) * (clubs ? POOL_CARD.rowWithClub : POOL_CARD.row);
}

// Some cards (their heights) in columns on one page: as few to a column as
// fit in the page's columns, in order, so three pools sit side by side and
// six make two rows of three. Null when they do not fit. A single card
// always fits: it fills the page.
function stackOnePage(heights: readonly number[], height: number): number[][] | null {
  if (heights.length === 1) return [[0]];
  for (let each = 1; each <= heights.length; each++) {
    const columns = Math.ceil(heights.length / each);
    if (columns > POOL_COLUMNS) continue;
    const stacks: number[][] = [];
    for (let start = 0; start < heights.length; start += each) stacks.push(heights.slice(start, start + each).map((_, index) => start + index));
    const fits = stacks.every((stack) => stack.reduce((sum, index) => sum + heights[index], 0) + TILE_GAP * (stack.length - 1) <= height);
    if (fits) return stacks;
  }
  return null;
}

// A division's pool cards (their heights) on as few pages as they fit,
// shared out evenly, each page in columns. Pages, then columns, then the
// index of each card.
export function packPools(heights: readonly number[], height: number = POOL_AREA_HEIGHT): number[][][] {
  for (let pageCount = 1; pageCount <= heights.length; pageCount++) {
    const pages = intoPages(
      heights.map((_, index) => index),
      Math.ceil(heights.length / pageCount),
    );
    const stacked = pages.map((page) => {
      const stacks = stackOnePage(
        page.map((index) => heights[index]),
        height,
      );
      return stacks ? stacks.map((stack) => stack.map((position) => page[position])) : null;
    });
    if (stacked.every((page) => page !== null)) return stacked as number[][][];
  }
  return heights.map((_, index) => [[index]]);
}

// The pages for one division's pools, with or without the clubs: with,
// unless leaving them out saves a page.
export function poolLayout(sizes: readonly number[]): { pages: number[][][]; clubs: boolean } {
  const withClubs = packPools(sizes.map((size) => poolCardHeight(size, true)));
  const without = packPools(sizes.map((size) => poolCardHeight(size, false)));
  return withClubs.length <= without.length ? { pages: withClubs, clubs: true } : { pages: without, clubs: false };
}

// "Pool A" and "Pool D" make "pools A to D"; other names are kept whole.
export function poolsPart(first: string, last: string): string {
  const short = (name: string) => name.replace(/^Pool\s+/i, "");
  return first.match(/^Pool\s/i) && last.match(/^Pool\s/i) ? `${short(first)} to ${short(last)}` : `${first} to ${last}`;
}


// The most first-round matches on one bracket page. Four (eight people)
// leaves the names about 40 pixels high on a 1080p TV, readable across a
// hall. A bigger bracket is shown in sections: see bracketSections.
export const SECTION_FIRST_ROUND = 4;

// What a division shows on the overview just now: its bracket once that is
// made, its final pool once that is drawn, its pool tables before, and
// nothing once it has been final a while.
export function divisionShowing(division: PublicDivision, now: number): "pools" | "bracket" | null {
  if (division.final && division.finalAt !== null && now - division.finalAt >= FINAL_LINGER_MS) return null;
  if (division.bracket) return "bracket";
  if (division.finalPool) return "pools";
  return division.pools.length > 0 ? "pools" : null;
}

// The tables a division's pools pages show: the final pool alone once it
// is drawn (nobody goes on from it), otherwise every pool.
function shownTables(division: PublicDivision): { tables: PublicPool[]; advancePerPool: number | null } {
  if (division.finalPool) return { tables: [division.finalPool], advancePerPool: null };
  return { tables: division.pools, advancePerPool: division.advancePerPool ?? null };
}

// A pool's card: who is fighting in it now, whether it is finished, and
// who goes on from it.
export function poolCard(pool: PublicPool, division: Pick<PublicDivision, "id" | "advancePerPool" | "withdrawn">, rings: readonly PublicRing[]): PoolCard {
  const fighting = rings.flatMap((ring) =>
    ring.current?.started && ring.current.divisionId === division.id && ring.current.stage === pool.name ? [ring.current.red.id, ring.current.blue.id] : [],
  );
  const out = new Set((division.withdrawn ?? []).map((fighter) => fighter.id));
  const withdrawn = pool.rows.filter((row) => out.has(row.fighter.id)).map((row) => row.fighter.id);
  const finished = pool.total > 0 && pool.done >= pool.total;
  const count = division.advancePerPool ?? null;
  let advancing: string[] | null = null;
  let levelAtCut = false;
  if (finished && count !== null && count > 0) {
    // Someone who withdrew keeps their row but does not go on: the next
    // person in the table moves up.
    const staying = pool.rows.filter((row) => !out.has(row.fighter.id));
    const goes = staying.slice(0, count);
    const stays = staying[count];
    levelAtCut = Boolean(stays && goes.length > 0 && stays.rank === goes[goes.length - 1].rank);
    advancing = levelAtCut ? goes.filter((row) => row.rank < (stays?.rank ?? Infinity)).map((row) => row.fighter.id) : goes.map((row) => row.fighter.id);
  }
  return { ...pool, fighting, finished, advancing, levelAtCut, withdrawn };
}

const poolPages: PageMaker = (state, now) =>
  state.divisions
    .filter((division) => divisionShowing(division, now) === "pools")
    .flatMap((division) => {
      const { tables, advancePerPool } = shownTables(division);
      const { pages, clubs } = poolLayout(tables.map((pool) => pool.rows.length));
      return pages.map((columns, index): OverviewPage => {
        const stacks = columns.map((column) => column.map((at) => poolCard(tables[at], { id: division.id, advancePerPool, withdrawn: division.withdrawn }, state.rings)));
        const pools = stacks.flat();
        return {
          kind: "pools",
          key: `pools-${division.id}-${index}`,
          division: division.name,
          divisionId: division.id,
          part: pages.length > 1 ? poolsPart(pools[0].name, pools[pools.length - 1].name) : null,
          final: division.finalPool ? true : undefined,
          columns: division.columns,
          pools,
          stacks,
          clubs,
          squeeze: pools.length === 1 && poolCardHeight(pools[0].rows.length, clubs) > POOL_AREA_HEIGHT,
        };
      });
    });

// The most round columns a bracket page draws. Four leave the names about
// 28 pixels high on a 1080p TV. A section with more rounds (a losers
// bracket has twice as many) is shown a few rounds at a time, at most
// WINDOW_COLUMNS to a page, every match where it sits in the whole tree.
export const MOST_TREE_COLUMNS = 4;
export const WINDOW_COLUMNS = 3;

export interface TreeWindow {
  from: number;
  to: number;
  // "Losers round 1 to losers round 3".
  label: string;
}

// The pages a section's rounds are drawn on: one, with no window, when it
// fits; otherwise even runs of rounds.
export function treeWindows(rounds: readonly PublicBracketRound[]): (TreeWindow | null)[] {
  if (rounds.length <= MOST_TREE_COLUMNS) return [null];
  const indices = rounds.map((_, index) => index);
  return intoPages(indices, WINDOW_COLUMNS).map((run) => {
    const from = run[0];
    const to = run[run.length - 1];
    const first = rounds[from].name;
    const last = rounds[to].name;
    return { from, to, label: `${first} to ${last.charAt(0).toLowerCase()}${last.slice(1)}` };
  });
}

// One page of a bracket.
export interface BracketSection {
  // Stable for the same bracket and rings, so a screen can be told to show
  // this section all the time: "whole", "ring-2", "half-1", "closing".
  key: string;
  // What the page title says after the division: "ring 2", "top half",
  // "closing rounds". Null for the whole bracket.
  label: string | null;
  // The ring that runs this section, or null for a whole bracket that is
  // spread over several rings.
  ringNumber: number | null;
  rounds: PublicBracketRound[];
  bronze: PublicBracketMatch | null;
}

function chunkLabels(count: number): { key: string; label: string }[] {
  if (count === 2) return [{ key: "half-1", label: "top half" }, { key: "half-2", label: "bottom half" }];
  if (count === 4) {
    return ["top quarter", "second quarter", "third quarter", "bottom quarter"].map((label, index) => ({ key: `quarter-${index + 1}`, label }));
  }
  return Array.from({ length: count }, (_, index) => ({ key: `part-${index + 1}`, label: `part ${index + 1} of ${count}` }));
}

// Splits a bracket into pages a hall can read from across the room.
//
// A bracket with four first-round matches or fewer is one page. A bigger
// one is shown in sections. When it is spread over several rings each
// ring's part is a section (cut again if it has more than four first-round
// matches), so a screen beside a ring can show that ring's part. On one ring
// it is cut into halves, quarters and so on. Each section follows its
// matches for as long as they stay inside it. Then a last section shows the
// closing rounds: the round where the sections first meet (and the round
// before, when it fits), through to the final and the bronze match.
//
// A double elimination bracket is cut the same way, one bracket at a time:
// the winners bracket's sections (keys "winners-..."), then the losers
// bracket's ("losers-..."), then the grand final with its second match
// ("grand-final"). The losers bracket's first round is losers round 1.
export function bracketSections(bracket: PublicBracket): BracketSection[] {
  const plan = bracket.ringPlan ?? { rings: [1], closingRing: 1 };
  if (bracket.kind !== "double") return treeSections(bracket.rounds, bracket.bronze, plan, null);
  const sections = [
    ...treeSections(bracket.rounds, null, plan, { key: "winners", label: "winners bracket" }),
    ...(bracket.losers.length > 0 ? treeSections(bracket.losers, null, plan, { key: "losers", label: "losers bracket" }) : []),
  ];
  if (bracket.grandFinal) {
    const rounds: PublicBracketRound[] = [{ round: 1, name: "Grand final", matches: [bracket.grandFinal] }];
    if (bracket.reset) rounds.push({ round: 0, name: "Grand final, second match", matches: [bracket.reset] });
    sections.push({ key: "grand-final", label: "grand final", ringNumber: plan.closingRing, rounds, bronze: null });
  }
  return sections;
}

// One tree of rounds (a whole single elimination bracket, or the winners or
// the losers bracket of a double elimination one) cut into sections. Each
// round's matches are fed by an even block of the first round's matches:
// with half as many matches as the round before, two each; with as many,
// one each. "prefix" names the bracket in each section's key and label.
function treeSections(
  rounds: PublicBracketRound[],
  bronze: PublicBracketMatch | null,
  plan: PublicBracket["ringPlan"],
  prefix: { key: string; label: string } | null,
): BracketSection[] {
  const keyOf = (key: string) => (prefix ? `${prefix.key}-${key}` : key);
  const labelOf = (label: string | null) => (prefix ? (label ? `${prefix.label}, ${label}` : prefix.label) : label);
  const firstRound = rounds[0]?.matches.length ?? 0;
  const spread = plan.rings.length > 1;
  if (firstRound <= SECTION_FIRST_ROUND) {
    const one = !spread && plan.rings[0] === plan.closingRing;
    return [{ key: keyOf("whole"), label: labelOf(null), ringNumber: one ? plan.closingRing : null, rounds, bronze }];
  }
  const size = firstRound * 2;

  // Groups of first-round matches, top to bottom, each with its ring.
  const ringOfMatch = sectionsOfFirstRound(size, plan.rings.length);
  const groups: { key: string; label: string; ringNumber: number; first: number[] }[] = [];
  const sectionsUsed = [...new Set(ringOfMatch)];
  for (const section of sectionsUsed) {
    const indices = ringOfMatch.flatMap((value, index) => (value === section ? [index] : []));
    const chunks = intoPages(indices, SECTION_FIRST_ROUND);
    const ringNumber = plan.rings[section] ?? plan.closingRing;
    const labels = chunkLabels(chunks.length);
    chunks.forEach((chunk, index) => {
      if (spread) {
        groups.push({
          key: chunks.length > 1 ? `ring-${ringNumber}-${index + 1}` : `ring-${ringNumber}`,
          label: chunks.length > 1 ? `ring ${ringNumber}, ${index + 1} of ${chunks.length}` : `ring ${ringNumber}`,
          ringNumber,
          first: chunk,
        });
      } else {
        groups.push({ ...labels[index], ringNumber, first: chunk });
      }
    });
  }
  const groupOfFirst = new Map<number, number>();
  groups.forEach((group, index) => group.first.forEach((first) => groupOfFirst.set(first, index)));
  // The group a match belongs to: the one all its first-round matches are
  // in, or null when it joins two.
  const groupOf = (match: PublicBracketMatch, round: PublicBracketRound): number | null => {
    const span = Math.max(1, Math.round(firstRound / Math.max(1, round.matches.length)));
    let found: number | null | undefined;
    for (let first = match.slot * span; first < (match.slot + 1) * span; first++) {
      const group = groupOfFirst.get(first) ?? null;
      if (found === undefined) found = group;
      else if (found !== group) return null;
    }
    return found ?? null;
  };

  const sections: BracketSection[] = groups.map((group, index) => ({
    key: keyOf(group.key),
    label: labelOf(group.label),
    ringNumber: group.ringNumber,
    rounds: rounds
      .map((round) => ({ ...round, matches: round.matches.filter((match) => groupOf(match, round) === index) }))
      .filter((round) => round.matches.length > 0),
    bronze: null,
  }));

  // The closing rounds: every match that joins two sections, and once a
  // round is small enough to fit, the whole of it, so the page reads as the
  // last rounds of the bracket. The round before the first that joins is
  // shown too, when it fits, so it is clear where everyone came from.
  let start = rounds.findIndex((round) => round.matches.some((match) => groupOf(match, round) === null));
  if (start < 0) start = rounds.length - 1;
  if (start > 0 && rounds[start - 1].matches.length <= SECTION_FIRST_ROUND) start -= 1;
  // In a big bracket over several rings, parts can meet while a round is
  // still too big for one page. Those meetings get pages of their own,
  // four at a time, before the closing rounds.
  const closing: PublicBracketRound[] = [];
  for (const round of rounds.slice(start)) {
    if (round.matches.length <= SECTION_FIRST_ROUND) {
      closing.push(round);
      continue;
    }
    const joins = intoPages(round.matches.filter((match) => groupOf(match, round) === null), SECTION_FIRST_ROUND);
    joins.forEach((matches, index) =>
      sections.push({
        key: keyOf(`joins-${round.round}-${index + 1}`),
        label: labelOf(`where the parts meet, ${round.name.toLowerCase()}${joins.length > 1 ? `, ${index + 1} of ${joins.length}` : ""}`),
        ringNumber: plan.closingRing,
        rounds: [{ ...round, matches }],
        bronze: null,
      }),
    );
  }
  sections.push({ key: keyOf("closing"), label: labelOf("closing rounds"), ringNumber: plan.closingRing, rounds: closing, bronze });
  return sections;
}

const bracketPages: PageMaker = (state, now) =>
  state.divisions
    .filter((division) => divisionShowing(division, now) === "bracket" && division.bracket)
    .flatMap((division) =>
      bracketSections(division.bracket as PublicBracket).flatMap((section) =>
        treeWindows(section.rounds).map(
          (window, index): OverviewPage => ({
            kind: "bracket",
            key: `bracket-${division.id}-${section.key}${index > 0 ? `-${index + 1}` : ""}`,
            division: division.name,
            divisionId: division.id,
            section: section.key,
            ringNumber: section.ringNumber,
            part: section.label,
            rounds: section.rounds,
            bronze: section.bronze,
            window,
            podium: division.placings ? division.placings.filter((placing) => placing.place <= 3) : null,
            final: division.final,
          }),
        ),
      ),
    );

// The rotation, in order: the ring tiles, then the pool
// tables and brackets of the divisions that are running.
const PAGE_MAKERS: PageMaker[] = [ringPages, poolPages, bracketPages];

// The most other pages between two turns of the rings, so people waiting
// to find their ring never wait through every pool table and bracket.
export const PAGES_BETWEEN_RINGS = 2;

// The rings come round again after every PAGES_BETWEEN_RINGS other pages:
// rings, two pages, rings, two pages, and so on.
export function ringsBetween(pages: OverviewPage[]): OverviewPage[] {
  const rings = pages.filter((page) => page.kind === "rings");
  const others = pages.filter((page) => page.kind !== "rings");
  if (rings.length === 0 || others.length <= PAGES_BETWEEN_RINGS) return pages;
  const out: OverviewPage[] = [...rings];
  for (let start = 0, turn = 1; start < others.length; start += PAGES_BETWEEN_RINGS, turn++) {
    if (start > 0) out.push(...rings.map((page) => ({ ...page, key: `${page.key}-again-${turn}` })));
    out.push(...others.slice(start, start + PAGES_BETWEEN_RINGS));
  }
  return out;
}

// The pages for one screen. "view" is what the organiser set for it on the
// desk (see overview-view.ts). Left out, everything.
//
// On an event of several days, "everything" and "rings" show the running
// day's pools and brackets only. A screen set to chosen divisions, or one
// part of a bracket, shows them whatever the day.
export function buildPages(all: PublicState, now: number, view: OverviewView = EVERYTHING): OverviewPage[] {
  const state = view.show === "everything" || view.show === "rings" ? { ...all, divisions: todaysDivisions(all) } : all;
  switch (view.show) {
    case "everything":
      return ringsBetween(PAGE_MAKERS.flatMap((make) => make(state, now)));
    case "rings": {
      const chosen = new Set(view.rings);
      // Only the chosen rings, and only the pools fought on them.
      const narrowed: PublicState = {
        ...state,
        rings: state.rings.filter((ring) => chosen.has(ring.number)),
        divisions: state.divisions.map((division) => {
          // Once a final pool is drawn the division shows only it, and only
          // on a screen that follows its ring.
          if (division.finalPool) return { ...division, pools: [], finalPool: chosen.has(division.finalPool.ringNumber) ? division.finalPool : null };
          return { ...division, pools: division.pools.filter((pool) => chosen.has(pool.ringNumber)) };
        }),
      };
      return ringsBetween(PAGE_MAKERS.flatMap((make) => make(narrowed, now)).filter((page) => {
        if (page.kind !== "bracket") return true;
        if (page.ringNumber !== null) return chosen.has(page.ringNumber);
        // A whole bracket spread over several rings: shown if any of them is chosen.
        const bracket = state.divisions.find((division) => division.id === page.divisionId)?.bracket;
        return Boolean(bracket && [...bracket.ringPlan.rings, bracket.ringPlan.closingRing].some((number) => chosen.has(number)));
      }));
    }
    case "divisions": {
      const chosen = new Set(view.divisionIds);
      const narrowed: PublicState = { ...state, divisions: state.divisions.filter((division) => chosen.has(division.id)) };
      return [...poolPages(narrowed, now), ...bracketPages(narrowed, now)];
    }
    case "section": {
      const narrowed: PublicState = { ...state, divisions: state.divisions.filter((division) => division.id === view.divisionId) };
      const all = [...poolPages(narrowed, now), ...bracketPages(narrowed, now)];
      const fixed = all.filter((page) => page.kind === "bracket" && page.section === view.section);
      // Until that section exists (the bracket is not made yet, or it is
      // smaller than expected), the division's own pages.
      return fixed.length > 0 ? fixed : all;
    }
  }
}

// Whether a screen with this setting is about this result: its ring, or
// its division.
export function viewShowsResult(view: OverviewView, result: Pick<PublicResult, "ringNumber" | "divisionId">): boolean {
  switch (view.show) {
    case "everything":
      return true;
    case "rings":
      return view.rings.includes(result.ringNumber);
    case "divisions":
      return view.divisionIds.includes(result.divisionId);
    case "section":
      return result.divisionId === view.divisionId;
  }
}

// Which page is up at a given moment. It goes by the server's clock, so every
// overview screen in the hall turns the page together, and a screen that is
// reloaded comes back on the same page as the rest.
export function pageIndexAt(pageCount: number, now: number, pageSeconds: number): number {
  if (pageCount <= 1) return 0;
  const each = Math.max(1, pageSeconds) * 1000;
  return Math.floor(now / each) % pageCount;
}

// ---------------------------------------------------------------------------
// Announcements
// ---------------------------------------------------------------------------

// How long a winner is announced after the result is confirmed.
export const WINNER_ANNOUNCE_MS = 15_000;
// A final call is announced until it is settled, but never for longer than
// this after it has run out, in case it is forgotten at the ring.
export const CALL_LINGER_MS = 2 * 60 * 1000;
// A final call with no set length is announced for this long at most.
export const OPEN_CALL_MS = 5 * 60 * 1000;
// With more than one thing to announce, each is shown for this long in turn.
export const ANNOUNCE_EACH_MS = 5_000;

export type Announcement =
  | { kind: "finalCall"; key: string; ringNumber: number; name: string; side: "red" | "blue"; endsAt: number | null }
  | { kind: "winner"; key: string; ringNumber: number; result: PublicResult };

// True while a final call should still be shown to the hall.
export function callShowing(call: { startedAt: number; endsAt: number | null }, now: number): boolean {
  const until = call.endsAt === null ? call.startedAt + OPEN_CALL_MS : call.endsAt + CALL_LINGER_MS;
  return now < until;
}

// Everything to announce right now: final calls first, then winners, each in
// ring order. A screen set to show only some rings or divisions only
// announces theirs.
export function announcementsAt(state: PublicState, now: number, view: OverviewView = EVERYTHING): Announcement[] {
  const calls: Announcement[] = [];
  const winners: Announcement[] = [];
  for (const ring of state.rings) {
    const call = ring.current?.call;
    if (call && callShowing(call, now) && ring.current && viewShowsResult(view, { ringNumber: ring.number, divisionId: ring.current.divisionId })) {
      calls.push({
        kind: "finalCall",
        key: `call-${ring.number}-${call.startedAt}`,
        ringNumber: ring.number,
        name: call.name,
        side: call.side,
        endsAt: call.endsAt,
      });
    }
    const last = ring.lastResult;
    // The winner goes away early if the ring's next match has already started.
    if (last && now - last.finishedAt < WINNER_ANNOUNCE_MS && now >= last.finishedAt && !ring.current?.started && viewShowsResult(view, last)) {
      winners.push({ kind: "winner", key: `winner-${last.id}-${last.finishedAt}`, ringNumber: ring.number, result: last });
    }
  }
  return [...calls, ...winners];
}

// The one announcement to show at this moment, taking turns when there are
// several. Null when there is nothing to announce.
export function announcementAt(list: readonly Announcement[], now: number): Announcement | null {
  if (list.length === 0) return null;
  return list[Math.floor(now / ANNOUNCE_EACH_MS) % list.length];
}

// "Final call: Rowan Pike to ring 2".
export function finalCallText(name: string, ringNumber: number): string {
  return `Final call: ${name} to ring ${ringNumber}`;
}

// A short line for a result, as in "Rowan Pike wins 7 to 3" or "Draw, 4 to 4".
export function resultLine(result: PublicResult): string {
  const score = `${result.score.red} to ${result.score.blue}`;
  if (result.reason === "forfeit" && (result.winner === "red" || result.winner === "blue")) {
    return `${result[result.winner].name} won by forfeit`;
  }
  if (result.winner === "draw") return `Draw, ${score}`;
  if (result.winner === "doubleLoss") return "Both fighters lose";
  const own = result.winner === "red" ? result.score.red : result.score.blue;
  const other = result.winner === "red" ? result.score.blue : result.score.red;
  return `${result[result.winner].name} wins ${own} to ${other}`;
}

// ---------------------------------------------------------------------------
// The clock
// ---------------------------------------------------------------------------

// What a match clock shows at a moment on the server's clock: the time left
// when the match has a limit, the time gone when it does not. In sudden
// death with no limit of its own, the time gone since sudden death began.
// A picture from an older version has no "suddenDeathFromMs".
export function clockShown(
  match: Pick<PublicCurrent, "clock" | "timeLimitMs"> & { suddenDeathFromMs?: number | null },
  serverNow: number,
): { ms: number; timeUp: boolean } {
  let reading = match.clock.elapsedMs;
  if (match.clock.running && match.clock.anchorAt !== null) reading += Math.max(0, serverNow - match.clock.anchorAt);
  if (match.timeLimitMs === null) return { ms: Math.max(0, reading - (match.suddenDeathFromMs ?? 0)), timeUp: false };
  reading = Math.min(reading, match.timeLimitMs);
  return { ms: Math.max(0, match.timeLimitMs - reading), timeUp: reading >= match.timeLimitMs };
}

// The words under a clock: whether it is running, stopped, or the match is
// paused for a medical hold (and for how long, given the server's time now).
export function clockLabel(
  match: Pick<PublicCurrent, "clock" | "onHold" | "phase" | "finishText" | "holdSince">,
  timeUp: boolean,
  serverNow?: number,
): string {
  if (match.onHold) {
    return match.holdSince != null && serverNow !== undefined ? `On hold for ${formatClock(Math.max(0, serverNow - match.holdSince))}` : "Medical hold";
  }
  if (match.finishText) return "Result to be confirmed";
  if (match.phase === "overtime") return "Overtime";
  if (match.phase === "suddenDeath") return "Sudden death";
  if (timeUp) return "Time is up";
  return match.clock.running ? "Clock running" : "Clock stopped";
}

// ---------------------------------------------------------------------------
// Scorecards
// ---------------------------------------------------------------------------

// A result only pops up if it was confirmed this recently: a screen that is
// switched on, or reconnects, does not replay old results.
export const SCORECARD_FRESH_MS = 60_000;
// A card still waiting its turn after this long is dropped.
export const SCORECARD_STALE_MS = 3 * 60_000;

// How a match ended, in a word or two, for a scorecard.
export function howItEnded(reason: FinishReason): string {
  switch (reason) {
    case "lead":
      return "Winning lead";
    case "cap":
      return "Reached the points cap";
    case "time":
      return "Time";
    case "overtime":
      return "Overtime";
    case "suddenDeath":
      return "Sudden death";
    case "refereeDecision":
      return "Referee's decision after sudden death";
    case "doubleLimit":
      return "Doubles limit";
    case "disqualified":
      return "Disqualification";
    case "forfeit":
      return "Forfeit";
    case "couldNotContinue":
      return "A fighter could not continue";
    case "endedEarly":
      return "Ended by the referee";
  }
}

// The scorecards one overview screen has to show. Results are queued as
// they are confirmed and shown one after another, each for the card time.
// While the screen is showing a match under way, a card never covers it
// for longer than the card time: after each card the screen stays clear
// for the same time before the next.
export interface ScorecardQueue {
  // Results this screen already knows about, so each pops up once.
  seen: string[];
  waiting: PublicResult[];
  showing: { result: PublicResult; until: number } | null;
  // No card before this time.
  clearUntil: number;
}

// A screen starts knowing every result there is, so nothing old pops up.
export function startScorecards(state: PublicState | null): ScorecardQueue {
  return { seen: state ? state.finished.map((result) => result.id) : [], waiting: [], showing: null, clearUntil: 0 };
}

const SEEN_KEPT = 1000;

// One step of the queue at time "now". "covering" is true while the page
// behind the card shows a match under way.
export function stepScorecards(
  queue: ScorecardQueue,
  state: PublicState,
  view: OverviewView,
  now: number,
  covering: boolean,
): ScorecardQueue {
  const cardMs = Math.max(0, state.scorecardSeconds ?? 0) * 1000;
  const seen = new Set(queue.seen);
  const fresh = state.finished
    .filter((result) => !seen.has(result.id))
    .filter((result) => now - result.finishedAt < SCORECARD_FRESH_MS && viewShowsResult(view, result))
    .sort((a, b) => a.finishedAt - b.finishedAt);
  for (const result of state.finished) seen.add(result.id);
  let waiting = cardMs > 0 ? [...queue.waiting, ...fresh] : [];
  let showing = queue.showing;
  let clearUntil = queue.clearUntil;
  if (showing && (now >= showing.until || cardMs === 0)) {
    showing = null;
    clearUntil = covering ? now + cardMs : now;
  }
  if (!showing && cardMs > 0 && now >= clearUntil) {
    waiting = waiting.filter((result) => now - result.finishedAt < SCORECARD_STALE_MS);
    const [next, ...rest] = waiting;
    if (next) {
      showing = { result: next, until: now + cardMs };
      waiting = rest;
    }
  }
  return { seen: [...seen].slice(-SEEN_KEPT), waiting, showing, clearUntil };
}
